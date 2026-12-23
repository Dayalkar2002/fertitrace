import { spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import JSZip from 'jszip';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { clinicProfile, type ConsentClinicProfile } from '@/lib/services-server/consent.service';
import { applyBoldToFilledValues, type ConsentFillFields, consentFormsRoot, escapeXml, normalizePageMargins } from './xml-helpers';
import { applyEllipsisAndBlankFills } from './ellipsis-fill';
import {
  applyForm6Fills,
  applyForm7Fills,
  applyForm8Fills,
  applyForm9Fills,
  applyForm10Fills,
  applyForm11Fills,
  applyForm12Fills,
  applyForm13Fills,
  applyForm14AFills,
  applyForm14BFills,
  applyForm15Fills,
  applyForm18Fills,
  applyFormDFills,
  applyFormHFills,
  applyFormIFills,
  applyIndoorConsentFormFills,
  applyPreparationSheetFills,
} from './art-forms-fill';
import {
  applyArtFormParagraphFills,
  applyInlineLabelUnderscoreFills,
  applyMiscFormsFill,
  applyRegexFills,
  fillParagraphsAfterLabels,
  fillSameParagraphLabels,
} from './generic-and-misc-fill';

export type { ConsentFillFields } from './xml-helpers';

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

const PRESETS = [
  { id: '1', title: 'Self Oocytes + Husband Sample + Self ET + Embryo Freezing', art: '6,9,12,14B,18', icmr: 'I', pcpndt: 'D', misc: '' },
  { id: '2', title: 'Self Oocytes + Husband Sample + NO ET + Freeze All', art: '6,9,12,14B,18', icmr: 'I', pcpndt: 'D', misc: '' },
  { id: '3', title: 'Self Oocytes + Husband Sample + FET', art: '6,9,12,14B,18', icmr: 'I', pcpndt: 'D', misc: 'Thaw Sheet' },
  { id: '4', title: 'Self Oocyte Freezing', art: '6,10,12', icmr: 'I', pcpndt: 'D', misc: '' },
  { id: '5', title: 'Self Oocyte Thaw + Husband Sample + Self ET', art: '6', icmr: 'I', pcpndt: 'D', misc: 'Thaw Sheet' },
  { id: '6', title: 'Self Oocytes Thaw + Donor Sample + ET', art: '6,8', icmr: 'I', pcpndt: 'D', misc: 'Thaw Sheet' },
  { id: '7', title: 'Oocyte Donor', art: '12,13', icmr: 'I', pcpndt: 'D', misc: '' },
  { id: '8', title: 'Donor Oocyte Freezing', art: '6,10', icmr: 'I', pcpndt: 'D', misc: '' },
  { id: '9', title: 'Oocyte Recipient', art: '6,9,AFFIDAVIT', icmr: 'I', pcpndt: 'D', misc: '' },
  { id: '10', title: 'Donor Oocyte Thaw + Donor Sample + ET Thaw Embryo Recipient', art: '6,8', icmr: 'I', pcpndt: 'D', misc: 'Thaw Sheet' },
  { id: '11', title: 'Donor Oocyte Thaw + Husband Sample + ET Recipient', art: '6,8', icmr: 'I', pcpndt: 'D', misc: 'Thaw Sheet' },
];

export { consentFormsRoot };

function isConsentFile(filePath: string) {
  const base = path.basename(filePath);
  if (base.startsWith('~$')) return false;
  const ext = path.extname(filePath).toLowerCase();
  if (ext !== '.doc' && ext !== '.docx' && ext !== '.rtf' && ext !== '.pdf') return false;
  try {
    return fs.statSync(filePath).size > 0;
  } catch {
    return false;
  }
}

function excluded(filePath: string) {
  const name = path.basename(filePath, path.extname(filePath));
  if (/\bForm\s*J\b/i.test(name) || /ICMR\s*Form\s*J/i.test(name)) return true;
  const compact = name.replace(/[\s_\-.()]+/g, '');
  return /BLASTOMERELOCATION|CONDITIONSOFREPORTING|IVFREPORTFORMAT|WARDREPORTFORMAT/i.test(compact);
}

export function safeUnderConsentRoot(relativePath: string) {
  const root = path.resolve(consentFormsRoot());
  const full = path.resolve(root, relativePath);
  if (full !== root && !full.startsWith(root + path.sep)) return null;
  return full;
}

function formatCategoryTitle(folderName: string): string {
  let title = (folderName || '').trim();
  title = title.replace(/^([A-Za-z])\.([A-Za-z])/, '$1. $2');
  title = title.replace(/PCPNDT\s*consent/i, 'PCPNDT Consent');
  title = title.replace(/\bconsent\s+forms\b/i, 'Consent Forms');
  title = title.replace(/\bICMR\s+consent\b/i, 'ICMR Consent');
  title = title.replace(/\bMiscellaneous\b/i, 'Miscellaneous');
  if (/miscellaneous/i.test(title) && !/form/i.test(title)) {
    title = `${title.trimEnd()} Forms`;
  }
  return title;
}

function formatFormDisplayName(folderName: string, fileNameNoExt: string): string {
  if (/icmr/i.test(folderName)) {
    if (/^(?:ICMR\s*)?Form\s*H\b/i.test(fileNameNoExt)) {
      return 'Form H (Consent for the Surgical Extraction of Sperm)';
    }
    if (/^(?:ICMR\s*)?Form\s*I\b/i.test(fileNameNoExt)) {
      return 'Form I (Consent for Oocyte Retrieval / Embryo Transfer)';
    }
  }
  return fileNameNoExt;
}

function getFormSortKey(folderName: string, filePath: string): string {
  const fileName = path.basename(filePath, path.extname(filePath));
  if (/ART\s*ACT/i.test(folderName)) {
    const m = fileName.match(/Form\s*(\d+)\s*([A-Za-z]?)/i);
    if (m) {
      const num = String(Number(m[1] || 0)).padStart(4, '0');
      const suffix = (m[2] || '').toUpperCase();
      return `F${num}${suffix}`;
    }
    return `A_${fileName}`;
  }
  return fileName;
}

export function listConsentCatalog(moduleName: string): {
  categories: ConsentCatalogCategory[];
  presets: ConsentCatalogPreset[];
} {
  const moduleKey = moduleName.toUpperCase() === 'IUI' ? 'IUI' : 'IVF';
  const moduleRoot = path.join(consentFormsRoot(), moduleKey);
  const categories: ConsentCatalogCategory[] = [];
  if (!fs.existsSync(moduleRoot)) return { categories, presets: [] };

  const folders = fs
    .readdirSync(moduleRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

  for (const folder of folders) {
    const dir = path.join(moduleRoot, folder);
    const forms = walkFiles(dir)
      .filter((file) => isConsentFile(file) && !excluded(file))
      .sort((a, b) => {
        const ka = getFormSortKey(folder, a);
        const kb = getFormSortKey(folder, b);
        const cmp = ka.localeCompare(kb, undefined, { sensitivity: 'base' });
        return cmp !== 0 ? cmp : path.basename(a).localeCompare(path.basename(b));
      })
      .map((file) => ({
        relativePath: path.relative(consentFormsRoot(), file).split(path.sep).join('/'),
        displayName: formatFormDisplayName(folder, path.basename(file, path.extname(file))),
      }));

    if (forms.length === 0) continue;
    const letter = (folder.match(/^([A-Z])\b/i) || ['', folder.slice(0, 1)])[1].toUpperCase();
    categories.push({ title: formatCategoryTitle(folder), letter, forms });
  }

  // Also inspect IUI forms so Form 8 cross-module linking resolves seamlessly when needed
  const iuiDir = path.join(consentFormsRoot(), 'IUI');
  const iuiForms: ConsentCatalogForm[] = fs.existsSync(iuiDir)
    ? walkFiles(iuiDir)
      .filter((file) => isConsentFile(file) && !excluded(file))
      .map((file) => ({
        relativePath: path.relative(consentFormsRoot(), file).split(path.sep).join('/'),
        displayName: path.basename(file, path.extname(file)),
      }))
    : [];

  const presets =
    moduleKey === 'IVF'
      ? PRESETS.map((preset) => resolvePresetWithExtras(preset, categories, iuiForms))
      : [];

  return { categories, presets };
}

function walkFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full));
    else out.push(full);
  }
  return out;
}

function resolvePresetWithExtras(
  preset: (typeof PRESETS)[number],
  categories: ConsentCatalogCategory[],
  iuiForms: ConsentCatalogForm[]
): ConsentCatalogPreset {
  const all = categories.flatMap((c) => c.forms);
  const art = categories.filter((c) => /ART ACT/i.test(c.title)).flatMap((c) => c.forms);
  const icmr = categories.filter((c) => /ICMR/i.test(c.title)).flatMap((c) => c.forms);
  const pcpndt = categories.filter((c) => /PCPNDT/i.test(c.title)).flatMap((c) => c.forms);
  const paths: string[] = [];
  const missing: string[] = [];
  const seen = new Set<string>();

  const add = (form: ConsentCatalogForm | undefined, label: string) => {
    if (!form) {
      missing.push(label);
      return;
    }
    if (seen.add(form.relativePath)) paths.push(form.relativePath);
  };

  for (const token of split(preset.art)) {
    const match =
      matchToken(art.length ? art : all, token) ||
      matchToken(all, token) ||
      (token === '8' ? matchToken(iuiForms, '8') : undefined);
    add(match, `ART:${token}`);
  }
  for (const token of split(preset.icmr)) {
    add(matchToken(icmr.length ? icmr : all, token) || matchToken(all, token), `ICMR:${token}`);
  }
  for (const token of split(preset.pcpndt)) {
    add(matchToken(pcpndt.length ? pcpndt : all, token) || matchToken(all, token), `PCPNDT:${token}`);
  }

  if (/thaw/i.test(preset.misc)) {
    let wantOocyte = /oocytes?\s*thaw|occytes?\s*thaw/i.test(preset.title);
    let wantEmbryo = /\bfet\b|thaw\s*embryo|embryo/i.test(preset.title);
    if (!wantOocyte && !wantEmbryo) {
      wantOocyte = true;
      wantEmbryo = true;
    }
    if (/\bfet\b/i.test(preset.title) && !wantOocyte) {
      wantOocyte = false;
      wantEmbryo = true;
    }
    for (const form of all) {
      if (!/thaw/i.test(form.displayName)) continue;
      const oocyte = /oocyte|ooyte/i.test(form.displayName);
      const embryo = /embryo/i.test(form.displayName);
        if ((wantOocyte && oocyte) || (wantEmbryo && embryo)) {
          if (seen.add(form.relativePath)) paths.push(form.relativePath);
        }
      }
    }

    return { id: preset.id, title: preset.title, paths, missing };
  }

  function split(csv: string) {
    return csv
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean);
  }

  function matchToken(forms: ConsentCatalogForm[], token: string) {
    if (token.toUpperCase() === 'AFFIDAVIT') return forms.find((f) => /affidavit/i.test(f.displayName));
    if (/^[A-Za-z]$/.test(token)) {
      const letter = token.toUpperCase();
      return forms.find((f) => new RegExp(`\\bForm\\s*${letter}\\b`, 'i').test(f.displayName));
    }
    const numbered = token.match(/^(\d+)\s*([A-Za-z]?)$/);
    if (!numbered) return forms.find((f) => f.displayName.toLowerCase().includes(token.toLowerCase()));
    const num = numbered[1];
    const suffix = (numbered[2] || '').toUpperCase();
    const hits = forms.filter((f) => new RegExp(`Form\\s*${num}\\s*([A-Za-z]?)\\b`, 'i').test(f.displayName));
    if (suffix) return hits.find((f) => new RegExp(`Form\\s*${num}\\s*${suffix}\\b`, 'i').test(f.displayName));
    return hits.find((f) => new RegExp(`Form\\s*${num}\\b(?!\\s*[A-Za-z])`, 'i').test(f.displayName)) || hits[0];
  }

  export function findGotenbergUrl(): string {
    const raw =
      process.env.GOTENBERG_URL ||
      process.env.GOTENBERG_ENDPOINT ||
      process.env.DOCX_PDF_CONVERTER_URL ||
      '';
    return raw.trim().replace(/\/+$/, '');
  }

  function buildGotenbergHeaders(): Record<string, string> {
    const headers: Record<string, string> = {};
    const apiKey = (process.env.GOTENBERG_API_KEY || '').trim();
    const user = (process.env.GOTENBERG_USERNAME || '').trim();
    const pass = process.env.GOTENBERG_PASSWORD || '';
    if (apiKey) {
      headers.Authorization = apiKey.toLowerCase().startsWith('bearer ') ? apiKey : `Bearer ${apiKey}`;
    } else if (user) {
      headers.Authorization = `Basic ${Buffer.from(`${user}:${pass}`).toString('base64')}`;
    }
    return headers;
  }

  async function convertWithGotenberg(
    gotenbergUrl: string,
    fileBuffer: Buffer,
    fileName: string
  ): Promise<Buffer> {
    const form = new FormData();
    form.append(
      'files',
      new Blob([new Uint8Array(fileBuffer)], {
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      }),
      fileName
    );

    const response = await fetch(`${gotenbergUrl}/forms/libreoffice/convert`, {
      method: 'POST',
      headers: buildGotenbergHeaders(),
      body: form,
      signal: AbortSignal.timeout(Number(process.env.GOTENBERG_TIMEOUT_MS) || 60000),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      throw new Error(
        `Gotenberg conversion failed (${response.status}): ${errText.slice(0, 200) || response.statusText}`
      );
    }

    return Buffer.from(await response.arrayBuffer());
  }

  async function mapWithConcurrency<T, R>(
    items: T[],
    limit: number,
    fn: (item: T, index: number) => Promise<R>
  ): Promise<R[]> {
    const results = new Array<R>(items.length);
    let cursor = 0;
    const worker = async () => {
      while (cursor < items.length) {
        const idx = cursor;
        cursor += 1;
        results[idx] = await fn(items[idx], idx);
      }
    };
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()));
    return results;
  }

  export async function buildConsentBookFromWord(
    relativePaths: string[],
    fields: ConsentFillFields,
    options?: { stampHeader?: boolean }
  ): Promise<{ buffer: Buffer; pageCount: number; convertedCount: number }> {
    const soffice = process.env.FORCE_GOTENBERG === 'true' ? '' : findSoffice();
    const gotenbergUrl = soffice ? '' : findGotenbergUrl();

    if (!soffice && !gotenbergUrl) {
      throw new Error(
        'LibreOffice is not installed and GOTENBERG_URL is not configured. Set GOTENBERG_URL in environment variables to convert Word forms to PDF.'
      );
    }

    const sources = relativePaths
      .map((relativePath) => ({ relativePath, full: safeUnderConsentRoot(relativePath) }))
      .filter(
        (item): item is { relativePath: string; full: string } =>
          Boolean(item.full && fs.existsSync(item.full) && isConsentFile(item.full))
      );
    if (sources.length === 0) throw new Error('None of the selected consent forms were found.');

    const clinic = clinicProfile();
    const work = fs.mkdtempSync(path.join(os.tmpdir(), 'fertitrace-consent-'));
    try {
      const prepared = await Promise.all(
        sources.map(async (source, index) => {
          const ext = path.extname(source.full).toLowerCase();
          const rawBuf = fs.readFileSync(source.full);
          if (rawBuf.length === 0) return null;
          if (ext === '.pdf') {
            return { index, ext, isPdf: true, buffer: rawBuf, filePath: source.full };
          }
          const isZip = rawBuf.length >= 2 && rawBuf[0] === 0x50 && rawBuf[1] === 0x4b;
          const filled = path.join(work, `form-${index}${ext}`);
          if (ext === '.docx' && isZip) {
            await fillDocx(source.full, filled, fields, clinic, source.relativePath);
          } else {
            fs.copyFileSync(source.full, filled);
          }
          return {
            index,
            ext,
            isPdf: false,
            buffer: fs.readFileSync(filled),
            filePath: filled,
          };
        })
      );

      const activeItems = prepared.filter((item): item is NonNullable<typeof item> => Boolean(item));
      if (activeItems.length === 0) {
        throw new Error('None of the selected consent template files contained convertible content.');
      }

      const pdfBuffers = await mapWithConcurrency(
        activeItems,
        gotenbergUrl ? 4 : 1,
        async (item) => {
          if (item.isPdf) return item.buffer;
          if (gotenbergUrl) {
            return convertWithGotenberg(gotenbergUrl, item.buffer, `form-${item.index}${item.ext}`);
          }
          const pdfPath = path.join(work, `form-${item.index}.pdf`);
          await convertWithLibreOffice(soffice, item.filePath, pdfPath, work);
          return fs.readFileSync(pdfPath);
        }
      );

      return await mergePdfBuffers(pdfBuffers, options?.stampHeader ? fields : undefined);
    } finally {
      fs.rmSync(work, { recursive: true, force: true });
    }
  }

  export function findSoffice() {
    const candidates = [
      process.env.LIBREOFFICE_PATH || '',
      'D:\\program\\soffice.com',
      'D:\\program\\soffice.exe',
      'D:\\LibreOffice\\program\\soffice.com',
      'D:\\LibreOffice\\program\\soffice.exe',
      'C:\\Program Files\\LibreOffice\\program\\soffice.com',
      'C:\\Program Files\\LibreOffice\\program\\soffice.exe',
      'C:\\Program Files (x86)\\LibreOffice\\program\\soffice.com',
      'C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe',
    ];
    return candidates.find((candidate) => candidate && fs.existsSync(candidate)) || '';
  }

  async function fillDocx(
    source: string,
    dest: string,
    fields: ConsentFillFields,
    clinic: ConsentClinicProfile,
    relativePath = ''
  ) {
    const zip = await JSZip.loadAsync(fs.readFileSync(source));
    const xmlFiles = Object.keys(zip.files).filter(
      (name) => name.startsWith('word/') && name.endsWith('.xml') && /document|header|footer/i.test(name)
    );
    const isMisc = /miscellaneous/i.test(relativePath) || /miscellaneous/i.test(source);
    for (const name of xmlFiles) {
      const entry = zip.file(name);
      if (!entry) continue;
      const raw = await entry.async('string');
      const updated = fillDocumentXml(raw, fields, clinic, isMisc, name, source);
      zip.file(name, updated);
    }
    fs.writeFileSync(dest, await zip.generateAsync({ type: 'nodebuffer' }));
  }

  function buildTokenMap(fields: ConsentFillFields, clinic: ConsentClinicProfile): Array<[string, string]> {
    const clinicNameAddress = [clinic.name, clinic.address].filter(Boolean).join(', ');
    const witnessCombined = [clinic.witnessName, clinic.witnessAddress].filter(Boolean).join(', ');
    const indoorLine =
      fields.uhid && fields.registrationNo && fields.uhid.toLowerCase() !== fields.registrationNo.toLowerCase()
        ? `smART: ${fields.uhid} / UHID: ${fields.registrationNo}`
        : fields.uhid || fields.registrationNo;

    return [
      ['<<PatientName>>', fields.patientName],
      ['<<Patient Name>>', fields.patientName],
      ['<<FemaleName>>', fields.patientName],
      ['<<WifeName>>', fields.patientName],
      ['<<HusbandName>>', fields.partnerName],
      ['<<PartnerName>>', fields.partnerName],
      ['<<MaleName>>', fields.partnerName],
      ['<<UHID>>', fields.uhid],
      ['<<PatientId>>', fields.uhid],
      ['<<smARTNo>>', fields.uhid],
      ['<<RegistrationNo>>', fields.registrationNo],
      ['<<ARTRegistrationNumber>>', clinic.artRegNo],
      ['<<ARTClinicRegNo>>', clinic.artRegNo],
      ['<<PCPNDTRegistrationNo>>', clinic.pcpndtRegNo],
      ['<<PCPNDT>>', clinic.pcpndtRegNo],
      ['<<Doctor>>', fields.doctor || clinic.doctorConsentForms || clinic.consultant1],
      ['<<DoctorName>>', fields.doctor || clinic.doctorConsentForms || clinic.consultant1],
      ['<<Address>>', fields.address],
      ['<<ResidenceAddress>>', fields.address],
      ['<<Mobile>>', fields.mobile],
      ['<<ContactNumber>>', fields.mobile],
      ['<<Diagnosis>>', fields.diagnosis],
      ['<<CycleNo>>', fields.cycleNo],
      ['<<CycleId>>', fields.cycleNo],
      ['<<CycleID>>', fields.cycleNo],
      ['<<Age>>', fields.age],
      ['<<DateOfBirth>>', fields.dob],
      ['<<DOB>>', fields.dob],
      ['<<Email>>', fields.email],
      ['<<Consultant>>', fields.referredBy || clinic.consultant1],
      ['<<ConsultantName>>', fields.referredBy || clinic.consultant1],
      ['<<ReferredBy>>', fields.referredBy],
      ['<<Consultant1>>', clinic.consultant1],
      ['<<Consultant2>>', clinic.consultant2],
      ['<<Consultant1RegistrationNo>>', clinic.consultant1Reg],
      ['<<Consultant2RegistrationNo>>', clinic.consultant2Reg],
      ['<<ConsultantAddress>>', clinic.consultantAddress],
      ['<<ConsultantRegistrationNo>>', clinic.consultantReg],
      ['<<ClinicAddress>>', clinic.address],
      ['<<ClinicName>>', clinic.name],
      ['<<ClinicNameAndAddress>>', clinicNameAddress],
      ['<<FacilityType>>', clinic.facilityType],
      ['<<TypeOfFacility>>', clinic.facilityType],
      ['<<WitnessNameAddress>>', witnessCombined],
      ['<<Witness>>', witnessCombined],
      ['<<FemaleAadhar>>', fields.femaleAadhar],
      ['<<MaleAadhar>>', fields.maleAadhar],
      ['<<PatientAadhar>>', fields.femaleAadhar],
      ['<<HusbandAadhar>>', fields.maleAadhar],
      ['<<ParentGuardian>>', fields.parentGuardian || ''],
      ['<<IndependentCounsellor>>', fields.independentCounsellor || clinic.independentCounsellor || ''],
      ['<<Date>>', fields.consentDate],
      ['<<Today>>', fields.consentDate],
      ['Dated: ........', fields.consentDate ? `Dated: ${fields.consentDate}` : 'Dated: ........'],
      ['Dated:........', fields.consentDate ? `Dated: ${fields.consentDate}` : 'Dated:........'],
      ['Dated: ..........', fields.consentDate ? `Dated: ${fields.consentDate}` : 'Dated: ..........'],
      ['Age: ..........', fields.age ? `Age: ${fields.age}` : 'Age: ..........'],
      ['Age:..........', fields.age ? `Age: ${fields.age}` : 'Age:..........'],
      ['Cycle No: ___________', fields.cycleNo ? `Cycle No: ${fields.cycleNo}` : 'Cycle No: ___________'],
      ['smART NO: _____________________________', fields.uhid ? `smART NO: ${fields.uhid}` : 'smART NO: _____________________________'],
      ['INDOOR NO / smART NO: _____________________________', indoorLine ? `INDOOR NO / smART NO: ${indoorLine}` : 'INDOOR NO / smART NO: _____________________________'],
      ['INDOOR NO / smART NO:_____________________________', indoorLine ? `INDOOR NO / smART NO: ${indoorLine}` : 'INDOOR NO / smART NO:_____________________________'],
    ];
  }

  function fillDocumentXml(
    xml: string,
    fields: ConsentFillFields,
    clinic: ConsentClinicProfile,
    isMisc = false,
    entryName = 'word/document.xml',
    sourcePath = ''
  ) {
    let out = xml;
    for (const [token, val] of buildTokenMap(fields, clinic)) {
      if (token && out.includes(token)) {
        out = out.split(token).join(escapeXml(val || ''));
      }
    }

    if (isMisc) {
      if (entryName.toLowerCase() === 'word/document.xml') {
        out = applyMiscFormsFill(out, fields, clinic, sourcePath);
        out = applyBoldToFilledValues(out, fields, clinic);
      }
      return out;
    }

    if (/Form\s*14B|Oocyte-Embryo Record/i.test(out)) {
      return normalizePageMargins(applyForm14BFills(out, fields));
    }
    if (/Form\s*14\s*A|For Oocyte Donors AADHAR card no/i.test(out)) {
      return normalizePageMargins(applyForm14AFills(out, fields));
    }
    if (/\bFORM\s*D\b/i.test(out) && /GENETIC COUNSELLING CENTRE/i.test(out)) {
      return normalizePageMargins(applyFormDFills(out, fields, clinic));
    }
    if (/CONSENT FORM FOR WITHDRAWAL/i.test(out) || (/\bFORM\s*18\b/i.test(out) && /For Commissioning Couple/i.test(out))) {
      return normalizePageMargins(applyForm18Fills(out, fields, clinic));
    }
    if (!/Donor of Oocytes/i.test(out) && (/Consent Form for the Donor of Sperm/i.test(out) || (/\bFORM\s*15\b/i.test(out) && /Donor of Sperm/i.test(out)))) {
      return normalizePageMargins(applyForm15Fills(out, fields, clinic));
    }

    out = applyRegexFills(out, fields, clinic);
    out = applyInlineLabelUnderscoreFills(out, fields, clinic);
    out = applyEllipsisAndBlankFills(out, fields, clinic);
    out = applyArtFormParagraphFills(out, fields, clinic);
    out = applyForm7Fills(out, fields, clinic);
    out = applyForm8Fills(out, fields, clinic);
    out = applyFormHFills(out, fields, clinic);
    out = applyFormIFills(out, fields, clinic);
    out = applyIndoorConsentFormFills(out, fields, clinic);
    out = applyPreparationSheetFills(out, fields);

    const isPrep = /PREPARATION AT THE TIME OF IVF BATCH/i.test(out);
    const isFormD = /\bFORM\s*D\b/i.test(out) || /GENETIC COUNSELLING CENTRE/i.test(out);
    if (!isPrep && !isFormD) {
      out = fillSameParagraphLabels(out, fields, clinic);
      out = fillParagraphsAfterLabels(out, fields, clinic);
    }

    out = applyBoldToFilledValues(out, fields, clinic);

    out = applyForm6Fills(out, fields, clinic);
    out = applyForm9Fills(out, fields, clinic);
    out = applyForm10Fills(out, fields, clinic);
    out = applyForm11Fills(out, fields, clinic);
    out = applyForm12Fills(out, fields, clinic);
    out = applyForm13Fills(out, fields, clinic);

    return normalizePageMargins(out);
  }

  function convertWithLibreOffice(soffice: string, source: string, pdfPath: string, work: string) {
    const outDir = path.join(work, `out-${path.basename(source, path.extname(source))}`);
    fs.mkdirSync(outDir, { recursive: true });
    const profile = path.join(outDir, 'profile');
    fs.mkdirSync(profile, { recursive: true });
    const profileUri = `file:///${profile.replace(/\\/g, '/')}`;
    const args = [
      '--headless',
      '--nologo',
      '--nolockcheck',
      '--nodefault',
      '--nofirststartwizard',
      '--norestore',
      `-env:UserInstallation=${profileUri}`,
      '--convert-to',
      'pdf',
      '--outdir',
      outDir,
      source,
    ];
    return new Promise<void>((resolve, reject) => {
      const child = spawn(soffice, args, { cwd: work, windowsHide: true });
      let stderr = '';
      child.stderr.on('data', (chunk) => {
        stderr += String(chunk);
      });
      child.on('error', reject);
      child.on('close', (code) => {
        const produced = path.join(outDir, `${path.basename(source, path.extname(source))}.pdf`);
        if (code !== 0 || !fs.existsSync(produced)) {
          reject(new Error(stderr.trim() || 'LibreOffice could not convert the Word form.'));
          return;
        }
        fs.copyFileSync(produced, pdfPath);
        resolve();
      });
    });
  }

  async function mergePdfBuffers(
    buffers: Buffer[],
    stampFields?: ConsentFillFields
  ): Promise<{ buffer: Buffer; pageCount: number; convertedCount: number }> {
    const merged = await PDFDocument.create();
    for (const buf of buffers) {
      const source = await PDFDocument.load(buf);
      const pages = await merged.copyPages(source, source.getPageIndices());
      pages.forEach((page) => merged.addPage(page));
    }

    if (stampFields) {
      const font = await merged.embedFont(StandardFonts.Helvetica);
      const stampText = `${stampFields.patientName}  |  UHID: ${stampFields.uhid}${stampFields.cycleNo ? `  |  Cycle: ${stampFields.cycleNo}` : ''
        }  |  Date: ${stampFields.consentDate}`;
      for (const page of merged.getPages()) {
        const { height } = page.getSize();
        page.drawText(stampText, {
          x: 34,
          y: height - 20,
          size: 7.5,
          font,
          color: rgb(0.32, 0.36, 0.42),
        });
      }
    }

    return {
      buffer: Buffer.from(await merged.save()),
      pageCount: merged.getPageCount(),
      convertedCount: buffers.length,
    };
  }
