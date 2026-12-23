import path from 'path';
import type { ConsentClinicProfile } from '@/lib/services-server/consent.service';
import { applyMiscCycleFill, resolveHeaderCycleAndCategory } from './misc-cycle-fill';
import {
  buildClinicNameAddress,
  compactDob,
  type ConsentFillFields,
  escapeXml,
  formatConsentDate,
  normalizeAddress,
  normalizePlainText,
  rebuildWholeParagraph,
  resolveDoctorWithoutTitle,
  resolveDoctorWithTitle,
  splitAddress,
} from './xml-helpers';

/**
 * Fills patient, partner, doctor, witness, and clinic details across "H. Miscellaneous" templates
 * while preserving each sheet's original margins, table geometry, and non-patient fields.
 * Mirrors smart App_Code/ConsentMiscFormsFill.cs.
 */

interface MiscFillContext {
  fileName: string;
  wife: string;
  husband: string;
  parentGuardian: string;
  uhid: string;
  cycleNo: string;
  category: string;
  age: string;
  numericAge: string;
  partnerAge: string;
  numericPartnerAge: string;
  dob: string;
  partnerDob: string;
  address: string;
  addrLine1: string;
  addrLine2: string;
  addrCity: string;
  pinCode: string;
  mobile: string;
  email: string;
  diagnosis: string;
  doctorWithTitle: string;
  doctorNoTitle: string;
  consultant: string;
  clinic: string;
  clinicName: string;
  clinicAddress: string;
  artReg: string;
  pcpndtReg: string;
  docReg: string;
  date: string;
  place: string;

  isClinicalHeaderSheet: boolean;
  isMonitoringChart: boolean;
  isEtNote: boolean;
  isPatientHistory: boolean;
  isTestRequisition: boolean;
  isComplaintForm4: boolean;
  isComplaintForm5: boolean;
  isConditionsOfReporting: boolean;
  isPatientInformedConsent: boolean;
  isPcpndtFormE: boolean;
  isPcpndtFormF: boolean;
  isPcpndtFormG: boolean;
  isIcmrM1OrM2: boolean;
  isIcmrR2: boolean;
  isIcmrS: boolean;
  isIcmrT: boolean;
  isIcmrU: boolean;
  isIcmrV: boolean;
  isIvfReport: boolean;
  isWardReport: boolean;
  isScheduleSheet: boolean;
  isBlastomerSheet: boolean;
}

function stripYearsSuffix(age: string): string {
  return (age || '').trim().replace(/\s*(?:Years?|Yrs?)\.?$/i, '').trim();
}

function extractIndianPin(text: string): string {
  const m = (text || '').match(/\b(\d{6})\b/);
  return m ? m[1] : '';
}

function resolvePlace(clinicAddress: string, patientCity: string): string {
  if (/mumbai/i.test(clinicAddress || '')) return 'Mumbai';
  if (patientCity && patientCity.trim()) return patientCity.trim();
  return 'Mumbai';
}

function joinComma(a: string, b: string): string {
  const aa = (a || '').trim();
  const bb = (b || '').trim();
  if (!aa) return bb;
  if (!bb) return aa;
  return `${aa}, ${bb}`;
}

function buildContext(fields: ConsentFillFields, clinic: ConsentClinicProfile, fileName: string, xml: string): MiscFillContext {
  const wife = (fields.patientName || '').trim();
  const husband = (fields.partnerName || '').trim();
  const parentGuardian = (fields.parentGuardian || '').trim();
  const uhid = (fields.uhid || fields.registrationNo || '').trim();

  const resolved = resolveHeaderCycleAndCategory(
    fields,
    fileName,
    (fields.cycleNo || '').trim(),
    (fields.patientType || fields.category || '').trim()
  );

  const age = (fields.age || '').trim();
  const partnerAge = (fields.partnerAge || '').trim();
  const address = normalizeAddress(fields.address);
  const { line1, line2, city } = splitAddress(fields.address);
  const doctorWithTitle = resolveDoctorWithTitle(fields, clinic);
  const doctorNoTitle = resolveDoctorWithoutTitle(fields, clinic);
  const consultant = (fields.referredBy || '').trim() || doctorWithTitle;
  const clinicStr = buildClinicNameAddress(clinic);
  const clinicName = (clinic.name || '').trim();
  const clinicAddress = (clinic.address || '').trim();
  const artReg = (clinic.artRegNo || '').trim();
  const pcpndtReg = (clinic.pcpndtRegNo || '').trim() || artReg;
  const docReg = (clinic.consultantReg || '').trim() || (clinic.consultant1Reg || '').trim();
  const date = formatConsentDate(fields.consentDate);

  const fn = (fileName || '').toUpperCase();
  const isMonitoringChart = fn.includes('MONITORING CHART') || /MONITORING CHART DATE/i.test(xml);
  const isEtNote = fn.includes('EMBRYO TRANSFER NOTE') || /Transfer Done By/i.test(xml);
  const isClinicalHeaderSheet =
    isMonitoringChart ||
    isEtNote ||
    fn.includes('FOLLICLE MONITORING') ||
    fn.includes('ART LAB REPORT') ||
    fn.includes('THAW') ||
    fn.includes('OOCYTE FREEZING') ||
    /Smart ID:/i.test(xml);

  return {
    fileName,
    wife,
    husband,
    parentGuardian,
    uhid,
    cycleNo: resolved.cycleNo,
    category: resolved.category,
    age,
    numericAge: stripYearsSuffix(age),
    partnerAge,
    numericPartnerAge: stripYearsSuffix(partnerAge),
    dob: compactDob(fields.dob),
    partnerDob: compactDob(fields.partnerDob || ''),
    address,
    addrLine1: line1,
    addrLine2: line2,
    addrCity: city,
    pinCode: extractIndianPin(address),
    mobile: (fields.mobile || '').trim(),
    email: (fields.email || '').trim(),
    diagnosis: (fields.diagnosis || '').trim(),
    doctorWithTitle,
    doctorNoTitle,
    consultant,
    clinic: clinicStr,
    clinicName,
    clinicAddress,
    artReg,
    pcpndtReg,
    docReg,
    date,
    place: resolvePlace(clinicAddress, city),

    isClinicalHeaderSheet,
    isMonitoringChart,
    isEtNote,
    isPatientHistory: fn.includes('PATIENT HISTORY') || /Patient History Sheet/i.test(xml),
    isTestRequisition: fn.includes('TEST REQUISITION') || /TEST REQUISITION FORM/i.test(xml),
    isComplaintForm4: fn.includes('4.FORMAT') || /Appeal No\./i.test(xml),
    isComplaintForm5: fn.includes('5.FORMAT') || /Complaint to Grievance Cell/i.test(xml),
    isConditionsOfReporting: fn.includes('CONDITIONS OF REPORTING') || /CONDITIONS OF REPORTING/i.test(xml),
    isPatientInformedConsent: fn.includes('PATIENT INFORMED CONSENT') || /Patient Informed Consent Form/i.test(xml),
    isPcpndtFormE: fn.includes('PCPNDT FORM E') || /FORM E FOR MAINTENANCE/i.test(xml),
    isPcpndtFormF: fn.includes('PCPNDT FORM F') || /FORM FOR MAINTENANCE OF RECORD IN CASE OF PRENATAL/i.test(xml),
    isPcpndtFormG: fn.includes('PCPNDT FORM G') || /For invasive techniques/i.test(xml),
    isIcmrM1OrM2:
      fn.includes('FORM M1') ||
      fn.includes('FORM M2') ||
      /Information on Oocyte Donor/i.test(xml) ||
      /Information on Surrogate/i.test(xml),
    isIcmrR2: fn.includes('FORM R2') || /Contract between the ART bank and the Surrogate/i.test(xml),
    isIcmrS: fn.includes('FORM S') || /Contract between the ART bank and the Patient/i.test(xml),
    isIcmrT: fn.includes('FORM T') || /Contract between the ART bank and the ART Clinic/i.test(xml),
    isIcmrU: fn.includes('FORM U') || /Contract between the Patient and the Surrogate/i.test(xml),
    isIcmrV: fn.includes('FORM V') || /Oath of Secrecy/i.test(xml),
    isIvfReport:
      !fn.includes('WARD REPORT') &&
      !/K \/ West Ward/i.test(xml) &&
      (fn.includes('IVF REPORT FORMAT') || /REPORT FORMAT FOR IVF CENTRES/i.test(xml)),
    isWardReport: fn.includes('WARD REPORT FORMAT') || /K \/ West Ward/i.test(xml),
    isScheduleSheet: fn.includes('SCHEDULE SHEET') || /EXP LMP Date/i.test(xml),
    isBlastomerSheet: fn.includes('BLASTOMERE') || /SLIDE NO/i.test(xml),
  };
}

function replaceUnderscoreSlot(text: string, labelPattern: string, value: string, suffix: string): string {
  if (!value) return text;
  const re = new RegExp(`${labelPattern}\\s*_{2,}`, 'gi');
  return text.replace(re, (m) => {
    const colon = m.indexOf(':');
    const label = colon >= 0 ? m.slice(0, colon + 1) : m;
    return `${label} ${value}${suffix}`;
  });
}

function replaceNthUnderscoreSlot(text: string, labelPattern: string, occurrence: number, value: string, suffix: string): string {
  if (!value || occurrence <= 0) return text;
  let seen = 0;
  const re = new RegExp(`${labelPattern}\\s*_{2,}`, 'gi');
  return text.replace(re, (m) => {
    seen += 1;
    if (seen !== occurrence) return m;
    const colon = m.indexOf(':');
    const label = colon >= 0 ? m.slice(0, colon + 1) : m;
    return `${label} ${value}${suffix}`;
  });
}

function stripRightIndentAndAlignLeft(para: string): string {
  return para
    .replace(/\s+w:right="\d+"/gi, '')
    .replace(/<w:jc\b[^>]*\/>/gi, '<w:jc w:val="left"/>');
}

function stripLeftIndent(para: string): string {
  return para.replace(/<w:ind\b[^>]*\/>/gi, '<w:ind w:left="0"/>');
}

function rebuildWithTabStops(para: string, tabbedText: string, pos1: number, pos2: number): string {
  let cleaned = para.replace(/<w:tabs>[\s\S]*?<\/w:tabs>/gi, '');
  const tabsXml =
    pos2 > 0
      ? `<w:tabs><w:tab w:val="left" w:pos="${pos1}"/><w:tab w:val="left" w:pos="${pos2}"/></w:tabs>`
      : `<w:tabs><w:tab w:val="left" w:pos="${pos1}"/></w:tabs>`;

  if (/<w:pPr\b[^>]*>/i.test(cleaned)) {
    cleaned = cleaned.replace(/(<w:pPr\b[^>]*>)/i, `$1${tabsXml}`);
  } else {
    cleaned = cleaned.replace(/(<w:p\b[^>]*>)/i, `$1<w:pPr>${tabsXml}</w:pPr>`);
  }

  const parts = (tabbedText || '').split('\t');
  const pStart = cleaned.indexOf('>') + 1;
  const pPrMatch = (cleaned.match(/<w:pPr\b[^>]*>[\s\S]*?<\/w:pPr>/i) || [''])[0];
  const rPr = (para.match(/<w:rPr\b[^>]*>[\s\S]*?<\/w:rPr>/i) || [''])[0];

  let runs = '';
  for (let i = 0; i < parts.length; i++) {
    if (i > 0) runs += `<w:r>${rPr}<w:tab/></w:r>`;
    runs += `<w:r>${rPr}<w:t xml:space="preserve">${escapeXml(parts[i])}</w:t></w:r>`;
  }

  return `${cleaned.slice(0, pStart)}${pPrMatch}${runs}</w:p>`;
}

function tryFillClinicalHeaderPara(para: string, plain: string, c: MiscFillContext): string | null {
  let filled = plain;

  if (/Smart ID:/i.test(filled)) {
    filled = replaceUnderscoreSlot(filled, 'Smart ID:', c.uhid, '  ');
    filled = replaceUnderscoreSlot(filled, 'Cycle ID:', c.cycleNo, '  ');
    filled = replaceUnderscoreSlot(filled, 'Category:', c.category, '');
  }

  if (/Name\s+of\s+Pat\s*ient:/i.test(filled)) {
    if (c.wife) {
      filled = filled.replace(/Name\s+of\s+Pat\s*ient:\s*_{2,}/gi, `Name of Patient: ${c.wife}  `);
    }
    filled = replaceUnderscoreSlot(filled, 'Husband Name:', c.husband, '  ');
  }

  if (/Patient DOB:/i.test(filled)) {
    filled = replaceUnderscoreSlot(filled, 'Patient DOB:', c.dob, '  ');
    filled = replaceNthUnderscoreSlot(filled, 'Age:', 1, c.age, '  ');
    filled = replaceUnderscoreSlot(filled, 'Husband DOB:', c.partnerDob, '  ');
    filled = replaceNthUnderscoreSlot(filled, 'Age:', 1, c.partnerAge, '');
  }

  if (c.isMonitoringChart && /^\s*Address:/i.test(filled) && filled.includes('_') && c.address) {
    filled = filled.replace(/Address:\s*_{2,}/gi, `Address: ${c.address}`);
  }

  if (/Pin Code:/i.test(filled)) {
    filled = replaceUnderscoreSlot(filled, 'Pin Code:', c.pinCode, '  ');
    filled = replaceUnderscoreSlot(filled, 'Mobile:', c.mobile, '');
  }

  if (/Email id:/i.test(filled) && /Referring Consultant:/i.test(filled)) {
    filled = `Email id: ${c.email}        Referring Consultant: ${c.consultant}`;
  }

  if (/DIAGNOSIS:/i.test(filled) && /MONITORING CHART DATE:/i.test(filled)) {
    filled = replaceUnderscoreSlot(filled, 'DIAGNOSIS:', c.diagnosis, '    ');
    filled = replaceUnderscoreSlot(filled, 'MONITORING CHART DATE:', c.date, '');
  }

  if (c.isEtNote && /Transfer Done By:/i.test(filled)) {
    filled = replaceUnderscoreSlot(filled, 'Date:', c.date, '    ');
    if (c.doctorNoTitle) {
      filled = filled.replace(/Transfer Done By:\s*Dr\.?\s*_{2,}/gi, `Transfer Done By: Dr. ${c.doctorNoTitle}  `);
    }
  }

  if (filled === plain) return null;
  return rebuildWholeParagraph(para, escapeXml(filled));
}

function tryFillPatientHistoryPara(para: string, plain: string, c: MiscFillContext): string | null {
  const t = plain.trim();
  if (/^Section A/i.test(t) && /Date:$/i.test(t)) {
    return rebuildWithTabStops(para, `Section A\tDate: ${c.date}`, 8400, 0);
  }
  if (/Name Of Patient/i.test(t) && /Age:/i.test(t) && /Sex:/i.test(t)) {
    return rebuildWithTabStops(para, `Name Of Patient: ${c.wife}\tAge: ${c.age}\tSex: Female`, 5200, 7200);
  }
  if (/^Address\s*&\s*Tel\. No\./i.test(t)) {
    const val = joinComma(c.address, c.mobile);
    if (val) return rebuildWholeParagraph(para, escapeXml(`Address & Tel. No. : ${val}`));
  }
  if (/Referring Doctor/i.test(t) && t.endsWith(':')) {
    const val = joinComma(c.consultant, c.clinicAddress);
    if (val) return rebuildWholeParagraph(para, escapeXml(`Name, Address & Tel. No. Of Referring Doctor : ${val}`));
  }
  if (/Provisional Diagnosis/i.test(t) && /Patient:/i.test(t) && c.diagnosis) {
    return rebuildWithTabStops(para, `Provisional Diagnosis\tPatient: ${c.diagnosis}`, 3400, 0);
  }
  return null;
}

function tryFillTestRequisitionPara(para: string, plain: string, c: MiscFillContext): string | null {
  const t = plain.trim();
  if (/^Date:$/i.test(t)) return rebuildWholeParagraph(para, escapeXml(`Date: ${c.date}`));
  if (/Patient Name:/i.test(t) && /Sample ID:/i.test(t)) {
    const cleaned = stripRightIndentAndAlignLeft(para);
    return rebuildWithTabStops(cleaned, `Patient Name: ${c.wife}\tSample ID: ${c.uhid}`, 5805, 0);
  }
  if (/Gender:/i.test(t) && /Age:/i.test(t)) {
    return rebuildWithTabStops(para, `Gender: Female\tAge: ${c.age}`, 5136, 0);
  }
  if (/^Address:$/i.test(t) && c.address) {
    return rebuildWholeParagraph(para, escapeXml(`Address: ${c.address}`));
  }
  if (/Telephone No:/i.test(t) && /EMAIL ID:/i.test(t)) {
    return rebuildWithTabStops(para, `Telephone No: ${c.mobile}\tEMAIL ID: ${c.email}`, 3800, 0);
  }
  if (/^Referring Doctor/i.test(t) && /Clinic Address:/i.test(t)) {
    const val = joinComma(c.doctorWithTitle, c.clinic);
    if (val) return rebuildWholeParagraph(para, escapeXml(`Referring Doctor\u2019s Name with Clinic Address: ${val}`));
  }
  return null;
}

function tryFillComplaintForm5Para(para: string, trimmed: string, c: MiscFillContext): string | null {
  if (/^Name of the Patient:$/i.test(trimmed) && c.wife) {
    return rebuildWholeParagraph(para, escapeXml(`Name of the Patient: ${c.wife}`));
  }
  if (/^Address line 1:$/i.test(trimmed) && c.addrLine1) {
    return rebuildWholeParagraph(para, escapeXml(`Address line 1: ${c.addrLine1}`));
  }
  if (/^Address line 2:$/i.test(trimmed) && c.addrLine2) {
    return rebuildWholeParagraph(para, escapeXml(`Address line 2: ${c.addrLine2}`));
  }
  if (/City:/i.test(trimmed) && /Postal code:/i.test(trimmed)) {
    return rebuildWithTabStops(para, `City: ${c.addrCity}\tPostal code: ${c.pinCode}`, 5571, 0);
  }
  if (/Contact Number:/i.test(trimmed) && /Email:/i.test(trimmed)) {
    return rebuildWithTabStops(para, `Contact Number: ${c.mobile}\tEmail: ${c.email}`, 5571, 0);
  }
  return null;
}

function tryFillComplaintForm4Para(para: string, trimmed: string, c: MiscFillContext): string | null {
  if (/^Name and Address of Appellant/i.test(trimmed)) {
    const val = joinComma(c.wife, c.address);
    if (val) {
      const wide = stripRightIndentAndAlignLeft(para);
      return rebuildWholeParagraph(wide, escapeXml(`Name and Address of Appellant: ${val}   Versus`));
    }
  }
  if (/details of the case/i.test(trimmed) && /Dated/i.test(trimmed)) {
    const wide = stripRightIndentAndAlignLeft(para);
    const replaced = trimmed.replace(/Dated[.\s\u2026]*/gi, `Dated: ${c.date}`);
    return rebuildWholeParagraph(wide, escapeXml(replaced));
  }
  if (/^Place\s*:/i.test(trimmed) && c.place) {
    return rebuildWholeParagraph(para, escapeXml(`Place: ${c.place}`));
  }
  return null;
}

function tryFillConditionsOfReportingPara(para: string, trimmed: string, c: MiscFillContext): string | null {
  if (/Indian/i.test(trimmed) && /residing/i.test(trimmed) && trimmed.startsWith('I')) {
    const line = `I, ${c.wife || '____________________'}, age ${c.numericAge || '____'}, adult, Indian Inhabitant, residing at ${c.address || '________________________________________'}`;
    return rebuildWholeParagraph(stripRightIndentAndAlignLeft(para), escapeXml(line));
  }
  if (/^Place:$/i.test(trimmed) && c.place) {
    return rebuildWholeParagraph(para, escapeXml(`Place: ${c.place}`));
  }
  if (/^Signature of Patient/i.test(trimmed) && /Date$/i.test(trimmed)) {
    return rebuildWithTabStops(para, `Signature of Patient\tDate: ${c.date}`, 5463, 0);
  }
  if (/^Signature of Witness/i.test(trimmed) && /Date$/i.test(trimmed)) {
    return rebuildWithTabStops(para, `Signature of Witness\tDate: ${c.date}`, 5483, 0);
  }
  return null;
}

function tryFillPatientInformedConsentPara(para: string, trimmed: string, c: MiscFillContext): string | null {
  if (/^Date\s*:[.\s\u2026]*$/i.test(trimmed)) {
    const clean = para.replace(/<w:ind\b[^>]*\/>/gi, '<w:ind w:left="7200"/>');
    return rebuildWholeParagraph(para.includes('8742') ? clean : para, escapeXml(`Date: ${c.date}`));
  }
  if (/^I\./i.test(trimmed) && /wife\/daughter/i.test(trimmed)) {
    const name = c.wife || '________________________';
    const rel = c.husband || '________________________';
    return rebuildWholeParagraph(para, escapeXml(`I, ${name} wife/daughter of ${rel}`));
  }
  if (/years residing/i.test(trimmed) && /age/i.test(trimmed)) {
    return rebuildWholeParagraph(
      para,
      escapeXml(`age ${c.numericAge || '____'} years residing at ${c.address || '________________________________________'}`)
    );
  }
  if (/^Place:/i.test(trimmed) && /Signature$/i.test(trimmed)) {
    return rebuildWithTabStops(para, `Place: ${c.place}\tSignature`, 5861, 0);
  }
  if (/^Name of Genetic\s*Clinic\s*:$/i.test(trimmed) && c.clinic) {
    return rebuildWholeParagraph(para, escapeXml(`Name of Genetic Clinic: ${c.clinic}`));
  }
  if (/^Clinic Registration\s*No\.?\s*:$/i.test(trimmed) && c.pcpndtReg) {
    return rebuildWholeParagraph(para, escapeXml(`Clinic Registration No. : ${c.pcpndtReg}`));
  }
  if (/Medical Personnel Performing/i.test(trimmed) && /Seal Of:/i.test(trimmed) && c.doctorWithTitle) {
    const wide = stripRightIndentAndAlignLeft(para);
    const filled = trimmed.replace(/Cordocentesis\s*:\s*Seal Of\s*:/gi, `Cordocentesis: ${c.doctorWithTitle}    Seal Of:`);
    return rebuildWholeParagraph(wide, escapeXml(filled));
  }
  return null;
}

function tryFillPcpndtFormEPara(para: string, trimmed: string, c: MiscFillContext): string | null {
  if (/^Name and address of Genetic Laboratory$/i.test(trimmed) && c.clinic) {
    return rebuildWholeParagraph(para, escapeXml(`Name and address of Genetic Laboratory: ${c.clinic}`));
  }
  if (/^Registration No$/i.test(trimmed) && c.pcpndtReg) {
    return rebuildWholeParagraph(para, escapeXml(`Registration No: ${c.pcpndtReg}`));
  }
  if (/^Patient.?s name$/i.test(trimmed) && c.wife) {
    return rebuildWholeParagraph(para, escapeXml(`Patient\u2019s name: ${c.wife}`));
  }
  if (/^Age$/i.test(trimmed) && c.age) {
    return rebuildWholeParagraph(para, escapeXml(`Age: ${c.age}`));
  }
  if (/^Husband.?s\s*\/\s*Father.?s name$/i.test(trimmed)) {
    const guard = c.husband || c.parentGuardian;
    if (guard) return rebuildWholeParagraph(para, escapeXml(`Husband\u2019s / Father\u2019s name: ${guard}`));
  }
  if (/^Full address with Tel/i.test(trimmed)) {
    const val = joinComma(c.address, c.mobile);
    if (val) return rebuildWholeParagraph(para, escapeXml(`Full address with Tel, No., if any: ${val}`));
  }
  if (/^Referred by or Sample sent by/i.test(trimmed)) {
    const val = joinComma(c.doctorWithTitle, c.clinic);
    if (val) {
      return rebuildWholeParagraph(
        stripRightIndentAndAlignLeft(para),
        escapeXml(`Referred by or Sample sent by (Full Name and address of Genetic Clinic): ${val} (Referral note to be preserved carefully with case papers)`)
      );
    }
  }
  if (/^Place:$/i.test(trimmed) && c.place) {
    return rebuildWholeParagraph(para, escapeXml(`Place: ${c.place}`));
  }
  if (/^Date:/i.test(trimmed) && /Medical Geneticist/i.test(trimmed)) {
    const docPart = joinComma(c.doctorWithTitle, c.docReg ? `Reg. No.: ${c.docReg}` : '');
    const right = docPart
      ? `Medical Geneticist / Director of the Institute: ${docPart}`
      : 'Medical Geneticist / Director of the Institute';
    return rebuildWithTabStops(para, `Date: ${c.date}\t${right}`, 5041, 0);
  }
  return null;
}

function tryFillPcpndtFormFPara(para: string, trimmed: string, c: MiscFillContext): string | null {
  if (trimmed === '.' && c.clinic) return rebuildWholeParagraph(para, escapeXml(c.clinic));
  if (/^Registration No\. \(Under PC/i.test(trimmed) && c.pcpndtReg) {
    return rebuildWholeParagraph(para, escapeXml(`Registration No. (Under PC & PNDT Act, 1994): ${c.pcpndtReg}`));
  }
  if (/Patient/i.test(trimmed) && /Age:/i.test(trimmed) && trimmed.includes('_')) {
    let filled = replaceUnderscoreSlot(trimmed, 'Patient.{0,3}s name:', c.wife, '  ');
    filled = replaceUnderscoreSlot(filled, 'Age:', c.age, '');
    return rebuildWholeParagraph(para, escapeXml(filled));
  }
  if (/Husband/i.test(trimmed) && /Father/i.test(trimmed) && /Mother/i.test(trimmed) && trimmed.includes('_')) {
    const guard = c.husband || c.parentGuardian;
    if (guard) return rebuildWholeParagraph(para, escapeXml(trimmed.replace(/:\s*_{2,}/g, `: ${guard}`)));
  }
  if (/^Full postal address of the patient/i.test(trimmed)) {
    const val = joinComma(c.address, c.mobile);
    if (val) return rebuildWholeParagraph(para, escapeXml(`Full postal address of the patient with Contact Number, if any: ${val}`));
  }
  if (/^\(a\) Referred by/i.test(trimmed)) {
    const val = joinComma(c.doctorWithTitle, c.clinic);
    if (val) return rebuildWholeParagraph(para, escapeXml(`(a) Referred by (Full name and address of Doctor(s)/ Genetic Counseling Centre): ${val}`));
  }
  if (/^Name of the doctor/i.test(trimmed) && c.doctorWithTitle && trimmed.includes('_')) {
    return rebuildWholeParagraph(para, escapeXml(trimmed.replace(/:\s*_{2,}/g, `: ${c.doctorWithTitle}`)));
  }
  if (
    /^(Date on which declaration|Date on which procedures|Date on which consent)/i.test(trimmed) &&
    trimmed.includes('_')
  ) {
    return rebuildWholeParagraph(para, escapeXml(trimmed.replace(/:\s*_{2,}/g, `: ${c.date}`)));
  }
  if (/^DR\.$/i.test(trimmed) && c.doctorWithTitle) return rebuildWholeParagraph(para, escapeXml(c.doctorWithTitle));
  if (/^\(REG\.\s*No\./i.test(trimmed)) {
    const reg = c.docReg || c.pcpndtReg;
    if (reg) return rebuildWholeParagraph(para, escapeXml(`(REG. No. ${reg})`));
  }
  if (/^Date:$/i.test(trimmed)) return rebuildWholeParagraph(para, escapeXml(`Date: ${c.date}`));
  if (/^Date:/i.test(trimmed) && /Signature\//i.test(trimmed)) {
    return rebuildWithTabStops(para, `Date: ${c.date}\tSignature/Thumb impression of the person undergoing`, 4600, 0);
  }
  if (/^Place:$/i.test(trimmed) && c.place) return rebuildWholeParagraph(para, escapeXml(`Place: ${c.place}`));
  if (/I, Mrs\.\/Mr\./i.test(trimmed) && c.wife) {
    return rebuildWholeParagraph(para, escapeXml(trimmed.replace(/I,\s*Mrs\.\/Mr\._{2,}/gi, `I, ${c.wife} `)));
  }
  if (/conducting ultrasonography\/image scanning/i.test(trimmed)) {
    let filled = trimmed;
    if (c.doctorWithTitle) filled = filled.replace(/I,\s*_{2,}/gi, `I, ${c.doctorWithTitle} `);
    if (c.wife) filled = filled.replace(/Ms\.\/\s*Mr\.?\s*_{2,}/gi, `${c.wife} `);
    if (filled !== trimmed) return rebuildWholeParagraph(para, escapeXml(filled));
  }
  return null;
}

function tryFillPcpndtFormGPara(para: string, trimmed: string, c: MiscFillContext): string | null {
  if (/^I,/i.test(trimmed) && /wife\/daughter of/i.test(trimmed)) {
    const w = c.wife || '________________';
    const h = c.husband || '________________';
    const a = c.numericAge || '____';
    return rebuildWholeParagraph(para, escapeXml(`I, ${w} wife/daughter of ${h}, Age ${a} years`));
  }
  if (/^residing/i.test(trimmed) && /here by state/i.test(trimmed) && c.address) {
    const replaced = trimmed.replace(/residing[.\s\u2026]+here by/gi, `residing at ${c.address} hereby`);
    return rebuildWholeParagraph(para, escapeXml(replaced));
  }
  if (/^Date:?$/i.test(trimmed)) return rebuildWholeParagraph(para, escapeXml(`Date: ${c.date}`));
  if (/^Place:/i.test(trimmed) && /Signature/i.test(trimmed)) {
    return rebuildWithTabStops(para, `Place: ${c.place}\tSignature of woman.`, 6200, 0);
  }
  if (/^Name, Signature/i.test(trimmed) && /Gynecologist/i.test(trimmed) && c.doctorWithTitle) {
    const doc = joinComma(c.doctorWithTitle, c.docReg ? `Reg. No.: ${c.docReg}` : '');
    const line = `${doc} \u2014 Name, Signature and Registration Number of Gynecologist / Medical Geneticist / Radiologist / Pediatrician / Director of the Clinic / Centre / Laboratory`;
    return rebuildWholeParagraph(stripLeftIndent(para), escapeXml(line));
  }
  return null;
}

function tryFillIcmrM1M2Para(para: string, trimmed: string, c: MiscFillContext): string | null {
  if (/Date of filling the form/i.test(trimmed)) {
    const filled = trimmed.replace(/\(except items [^)]+\)/i, `$&: ${c.date}`);
    if (filled !== trimmed) return rebuildWholeParagraph(para, escapeXml(filled));
  }
  if (/Name\(s\) and signature\(s\) with date/i.test(trimmed) && c.doctorWithTitle) {
    return rebuildWholeParagraph(para, escapeXml(`${trimmed} ${c.doctorWithTitle} (${c.date})`));
  }
  return null;
}

function tryFillIcmrContractPara(para: string, trimmed: string, c: MiscFillContext): string | null {
  if (c.isIcmrR2 && /parent\(s\),/i.test(trimmed) && trimmed.includes('_') && c.wife) {
    const couple = c.husband ? `${c.wife} and ${c.husband}` : c.wife;
    return rebuildWholeParagraph(
      para,
      escapeXml(trimmed.replace(/parent\(s\),\s*_{2,}\s*and\s*_{2,}/gi, `parent(s), ${couple}`))
    );
  }
  if (c.isIcmrS) {
    if (/^Second Part/i.test(trimmed) && /Shri\/Kum\.\/Smt\./i.test(trimmed) && c.wife) {
      return rebuildWholeParagraph(
        para,
        escapeXml(`Second Part being Shri/Kum./Smt. ${c.wife} aged ${c.numericAge || '____'}, residing at ${c.address || '____________________'}`)
      );
    }
    if (/^, and Shri/i.test(trimmed) && c.husband) {
      return rebuildWholeParagraph(
        para,
        escapeXml(`, and Shri / Kum. / Smt. ${c.husband} aged ${c.numericPartnerAge || '____'}, residing at ${c.address || '____________________'}`)
      );
    }
    if (/registration no\./i.test(trimmed) && trimmed.includes('_') && c.artReg) {
      return rebuildWholeParagraph(
        para,
        escapeXml(trimmed.replace(/\(registration\s+no\._+\s*\)/gi, `(registration no. ${c.artReg})`))
      );
    }
  }
  if (c.isIcmrT && /^Second Part being/i.test(trimmed) && c.clinicName) {
    return rebuildWholeParagraph(
      para,
      escapeXml(
        `Second Part being ${c.clinicName} ART clinic having its clinic at ${c.clinicAddress}, and the registered office at ${c.clinicAddress}, herein referred to as the Clinic (which expression shall, unless repugnant to the context or meaning thereof, be deemed to mean and include legal representatives, administrators, etc., of the said Clinic)`
      )
    );
  }
  if (c.isIcmrU) {
    if (/^First Part being/i.test(trimmed) && /patient, Mr/i.test(trimmed)) {
      const first = c.husband || c.wife;
      const firstAge = c.husband ? c.numericPartnerAge : c.numericAge;
      if (first) {
        return rebuildWholeParagraph(
          para,
          escapeXml(
            `First Part being the party [individual / couple, that may or may not be the genetic parent(s) of the child to be born] seeking surrogacy, herein referred to as the patient, ${first}, aged ${firstAge || '____'}, residing at ${c.address || '____________________'}`
          )
        );
      }
    }
    if (/^and \/ or Ms/i.test(trimmed) && c.wife) {
      return rebuildWholeParagraph(
        para,
        escapeXml(
          `and / or Ms. ${c.wife}, aged ${c.numericAge || '____'}, residing at ${c.address || '____________________'} (which expression shall, unless repugnant to the context or meaning thereof, be deemed to mean and include legal representatives, administrators, etc., of the said party);`
        )
      );
    }
  }
  if (c.isIcmrV) {
    if (/^I,/i.test(trimmed) && /Chairman\/Member of/i.test(trimmed)) {
      let filled = trimmed;
      if (c.doctorWithTitle) filled = filled.replace(/I,\s*[\u2026.]+,/gi, `I, ${c.doctorWithTitle},`);
      if (c.clinicName) filled = filled.replace(/Chairman\/Member of\s*[\u2026.]+,/gi, `Chairman/Member of ${c.clinicName},`);
      if (c.artReg) filled = filled.replace(/with registration no[\u2026.]+/gi, `with registration no. ${c.artReg}`);
      if (filled !== trimmed) return rebuildWholeParagraph(para, escapeXml(filled));
    }
    if (/^Date:/i.test(trimmed) && /Signature$/i.test(trimmed)) {
      return rebuildWithTabStops(para, `Date: ${c.date}\tSignature`, 5600, 0);
    }
    if (/^Place:/i.test(trimmed) && /\(Name\)$/i.test(trimmed)) {
      return rebuildWithTabStops(para, `Place: ${c.place}\t${c.doctorWithTitle ? `(${c.doctorWithTitle})` : '(Name)'}`, 5600, 0);
    }
  }
  return null;
}

function isCellEmpty(cellXml: string): boolean {
  return !(cellXml || '').replace(/<[^>]+>/g, '').trim();
}

function fillEmptyCellText(cellXml: string, value: string, halfPtSize = 0): string {
  const rPr = halfPtSize > 0 ? `<w:rPr><w:sz w:val="${halfPtSize}"/><w:szCs w:val="${halfPtSize}"/></w:rPr>` : '';
  return cellXml.replace(/<w:p\b[^>]*\/>|<w:p\b[^>]*(?<!\/)>[\s\S]*?<\/w:p>/gi, (pm) => {
    if (pm.endsWith('/>')) {
      return `<w:p><w:r>${rPr}<w:t xml:space="preserve">${escapeXml(value)}</w:t></w:r></w:p>`;
    }
    return rebuildWholeParagraph(pm, escapeXml(value));
  });
}

function fillLogTableFirstRow(xml: string, c: MiscFillContext): string {
  const tblMatch = xml.match(/<w:tbl\b[\s\S]*?<\/w:tbl>/i);
  if (!tblMatch || tblMatch.index === undefined) return xml;

  const tblStr = tblMatch[0];
  const rows = [...tblStr.matchAll(/<w:tr\b[\s\S]*?<\/w:tr>/gi)];
  const targetRowIdx = c.isWardReport ? 2 : 1;
  if (rows.length <= targetRowIdx) return xml;

  const rowM = rows[targetRowIdx];
  const rowStr = rowM[0];
  const cells = [...rowStr.matchAll(/<w:tc\b[\s\S]*?<\/w:tc>/gi)];
  const updatedCells = new Map<number, string>();

  if (c.isScheduleSheet && cells.length >= 2 && isCellEmpty(cells[0][0]) && c.wife) {
    updatedCells.set(0, fillEmptyCellText(cells[0][0], c.wife, 16));
    if (isCellEmpty(cells[1][0]) && c.numericAge) {
      updatedCells.set(1, fillEmptyCellText(cells[1][0], c.numericAge, 16));
    }
  } else if (c.isBlastomerSheet && cells.length >= 2 && isCellEmpty(cells[1][0]) && c.wife) {
    updatedCells.set(1, fillEmptyCellText(cells[1][0], c.wife));
  } else if (c.isWardReport && cells.length >= 3 && isCellEmpty(cells[1][0]) && c.clinicName) {
    updatedCells.set(1, fillEmptyCellText(cells[1][0], c.clinicName));
    if (isCellEmpty(cells[2][0]) && c.artReg) {
      updatedCells.set(2, fillEmptyCellText(cells[2][0], c.artReg));
    }
  }

  if (!updatedCells.size) return xml;

  let rowOut = '';
  let pos = 0;
  for (let i = 0; i < cells.length; i++) {
    const idx = cells[i].index || 0;
    rowOut += rowStr.slice(pos, idx);
    pos = idx + cells[i][0].length;
    rowOut += updatedCells.get(i) ?? cells[i][0];
  }
  rowOut += rowStr.slice(pos);

  const rowStart = rowM.index || 0;
  const newTbl = tblStr.slice(0, rowStart) + rowOut + tblStr.slice(rowStart + rowStr.length);
  return xml.slice(0, tblMatch.index) + newTbl + xml.slice(tblMatch.index + tblStr.length);
}

function widenPcpndtFormEFooterColumn(xml: string): string {
  return xml.replace(
    /<w:cols w:num="2" w:space="720" w:equalWidth="0">\s*<w:col w:w="755" w:space="4115"\/>\s*<w:col w:w="5450"\/>\s*<\/w:cols>/i,
    '<w:cols w:num="2" w:space="720" w:equalWidth="0"><w:col w:w="2200" w:space="2670"/><w:col w:w="5450"/></w:cols>'
  );
}

export function applySmartMiscFormsFill(
  xml: string,
  fields: ConsentFillFields,
  clinic: ConsentClinicProfile,
  sourcePath: string
): string {
  if (!xml) return xml;
  const fileName = sourcePath ? path.basename(sourcePath, path.extname(sourcePath)) : '';
  const c = buildContext(fields, clinic, fileName, xml);

  let inRespondentSection = false;
  let skipNextPureUnderscorePara = false;

  let out = xml.replace(/<w:p\b[^>]*(?<!\/)>[\s\S]*?<\/w:p>/gi, (para) => {
    const plain = normalizePlainText(para);
    if (!plain) return para;
    const trimmed = plain.trim();

    if (skipNextPureUnderscorePara) {
      skipNextPureUnderscorePara = false;
      if (/^[_\s]+$/.test(trimmed)) return '';
    }

    if (c.isComplaintForm5 && /Respondent/i.test(trimmed) && /Details of Complaint Filed Against/i.test(trimmed)) {
      inRespondentSection = true;
      return para;
    }

    if (c.isClinicalHeaderSheet) {
      const updated = tryFillClinicalHeaderPara(para, plain, c);
      if (updated !== null) return updated;
    }
    if (c.isPatientHistory) {
      const updated = tryFillPatientHistoryPara(para, plain, c);
      if (updated !== null) return updated;
    }
    if (c.isTestRequisition) {
      const updated = tryFillTestRequisitionPara(para, plain, c);
      if (updated !== null) return updated;
    }
    if (c.isComplaintForm5 && !inRespondentSection) {
      const updated = tryFillComplaintForm5Para(para, trimmed, c);
      if (updated !== null) return updated;
    } else if (c.isComplaintForm5 && inRespondentSection && /^Date:/i.test(trimmed)) {
      return rebuildWholeParagraph(para, escapeXml(`Date: ${c.date}`));
    }
    if (c.isComplaintForm4) {
      const updated = tryFillComplaintForm4Para(para, trimmed, c);
      if (updated !== null) return updated;
    }
    if (c.isConditionsOfReporting) {
      const updated = tryFillConditionsOfReportingPara(para, trimmed, c);
      if (updated !== null) return updated;
    }
    if (c.isPatientInformedConsent) {
      const updated = tryFillPatientInformedConsentPara(para, trimmed, c);
      if (updated !== null) return updated;
    }
    if (c.isPcpndtFormE) {
      const updated = tryFillPcpndtFormEPara(para, trimmed, c);
      if (updated !== null) return updated;
    }
    if (c.isPcpndtFormF) {
      const updated = tryFillPcpndtFormFPara(para, trimmed, c);
      if (updated !== null) {
        if (/^(Full postal address of the patient|\(a\) Referred by)/i.test(trimmed)) {
          skipNextPureUnderscorePara = true;
        }
        return updated;
      }
    }
    if (c.isPcpndtFormG) {
      const updated = tryFillPcpndtFormGPara(para, trimmed, c);
      if (updated !== null) return updated;
    }
    if (c.isIcmrM1OrM2) {
      const updated = tryFillIcmrM1M2Para(para, trimmed, c);
      if (updated !== null) return updated;
    }
    if (c.isIcmrR2 || c.isIcmrS || c.isIcmrT || c.isIcmrU || c.isIcmrV) {
      const updated = tryFillIcmrContractPara(para, trimmed, c);
      if (updated !== null) return updated;
    }
    if (c.isIvfReport) {
      if (/^Name of Centre/i.test(trimmed) && c.clinic) {
        return rebuildWholeParagraph(para, escapeXml(`Name of Centre : ${c.clinic}`));
      }
      if (/^Reg\.?\s*No\.?$/i.test(trimmed) && c.artReg) {
        return rebuildWholeParagraph(para, escapeXml(`Reg. No. ${c.artReg}`));
      }
    }

    return para;
  });

  if (fields.cycleData) {
    out = applyMiscCycleFill(out, fields, sourcePath);
  }
  if (c.isPcpndtFormE) {
    out = widenPcpndtFormEFooterColumn(out);
  }
  if (c.isScheduleSheet || c.isBlastomerSheet || c.isWardReport) {
    out = fillLogTableFirstRow(out, c);
  }

  return out;
}
