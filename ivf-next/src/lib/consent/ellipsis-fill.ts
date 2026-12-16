import type { ConsentClinicProfile } from '@/lib/services-server/consent.service';
import {
  buildClinicNameAddress,
  buildNameAddress,
  compactDob,
  type ConsentFillFields,
  escapeXml,
  formatConsentDate,
  normalizeAddress,
  normalizePlainText,
  resolveDoctorWithTitle,
  resolveDoctorWithoutTitle,
  resolvePatientHonorific,
} from './xml-helpers';

function applyForm12LabelInserts(xml: string, fields: ConsentFillFields, clinic: ConsentClinicProfile): string {
  const patientBlock = escapeXml(buildNameAddress(fields.patientName, fields.address));
  const clinicStr = escapeXml(buildClinicNameAddress(clinic));
  const doctorNoTitle = escapeXml(resolveDoctorWithoutTitle(fields, clinic));
  const wife = escapeXml((fields.patientName || '').trim());
  const husband = escapeXml((fields.partnerName || '').trim());
  const gap = '(?:<[^>]+>|&[^;]+;|\\s)*';

  let out = xml;
  if (patientBlock) {
    out = out.replace(
      new RegExp(`Name\\(s\\) and address\\(es\\) of patient${gap}Name and address of the Clinic:`, 'gi'),
      `Name(s) and address(es) of patient: ${patientBlock} Name and address of the Clinic:`
    );
  }
  if (clinicStr) {
    out = out.replace(
      new RegExp(`Name and address of the Clinic:${gap}I have asked`, 'gi'),
      `Name and address of the Clinic: ${clinicStr} I have asked`
    );
  }
  if (doctorNoTitle) {
    out = out.replace(
      /full discussion with[\s._\u2026-]{3,}/gi,
      `full discussion with Dr. ${doctorNoTitle} `
    );
  }
  if (wife && husband) {
    out = out.replace(
      /personally explained to[\s._\u2026-]{2,}and[\s._\u2026-]{2,}/gi,
      `personally explained to ${wife} and ${husband} `
    );
  }
  return out;
}

function buildReplacementQueue(plain: string, fields: ConsentFillFields, clinic: ConsentClinicProfile): string[] | null {
  if (!plain) return null;
  const lower = plain.toLowerCase();
  const has = (needle: string) => lower.includes(needle.toLowerCase());

  const wife = (fields.patientName || '').trim();
  const husband = (fields.partnerName || '').trim();
  const doctor = resolveDoctorWithTitle(fields, clinic);
  const doctorNoTitle = resolveDoctorWithoutTitle(fields, clinic);
  const date = formatConsentDate(fields.consentDate);
  const clinicStr = buildClinicNameAddress(clinic);
  const addr = normalizeAddress(fields.address);
  const mobile = (fields.mobile || '').trim();
  const femAadhar = (fields.femaleAadhar || '').trim();
  const clinician = [doctor, (clinic.consultantAddress || '').trim() || clinicStr].filter(Boolean).join(', ');
  const counsellor = (fields.independentCounsellor || clinic.independentCounsellor || '').trim();

  if (has('consent to freezing of my') && has('(sperm/oocyte)') && has('parents/legal guardian')) {
    return [wife, '', clinicStr, ''];
  }

  if (
    has('alternate contact') ||
    has('hereby name') ||
    has('contact details of alternate') ||
    /^(?:Name|Address|Phone Number)\s*[:-]?\s*$/i.test(plain.trim())
  ) {
    return null;
  }

  if (has('i/we,') && has('consent to freezing of the my') && has('(sperm/oocyte)')) {
    return [wife, husband, '', clinicStr, ''];
  }

  if (has('i/we,') && has('consent to freezing of the embryos')) {
    return [wife, husband, husband, wife, ''];
  }

  if (has('consent to freezing of the embryos') && has('sperm of') && has('oocyte of')) {
    return [husband, husband, wife, ''];
  }

  if (has('i/we,') && has('consent to freezing') && !has('consent to freezing of the embryos')) {
    return [wife, husband, '', 'oocytes', clinicStr, ''];
  }

  if (has('i ') && has('consent to freezing of my') && !has('i/we')) {
    return [wife, 'oocyte', clinicStr, ''];
  }

  if (/^I\/We,[\s._\u2026-]{3,}and\s*$/i.test(plain.trim())) return [wife];
  if (/^I\/\s*we have personally explained to[\s._\u2026-]{3,}and\s*$/i.test(plain.trim())) return [wife];
  if (/^[\s._\u2026-]{3,}\s*the details and implications/i.test(plain.trim())) return [husband];

  if (has('explained to') && has('signing this consent')) {
    return has(' and ') ? [wife, husband] : [wife];
  }

  if (has('personally explained to') && has(' and ')) return [wife, husband];
  if (has('being husband and wife') && has('authorize')) return [wife, husband, doctorNoTitle || doctor];
  if (has('to be handed over to my wife/')) return [wife];
  if (has('to be handed over to my husband/')) return [husband];

  if ((has('i, ms.') || has('i, ms') || has('i, mrs')) && has('aadhar card number')) {
    const titled = wife ? `${resolvePatientHonorific(wife)} ${wife}` : '';
    return [titled, addr, mobile, femAadhar];
  }

  if ((has('i, mr.') || has('i, mr')) && has('aadhar card number')) return null;

  if (has('full discussion with') && has('about the above')) return [doctor];
  if (has('discussion with dr') && has('clinician')) return [doctorNoTitle, clinician, date];
  if (has('counselled by') && has('counsellor')) return [counsellor, '', date];
  if (has('art clinic') && has('name and address')) return [clinicStr];
  if (has('art clinic/bank') && has('name and address')) return [clinicStr];

  if (has('date:') && has('place:') && !has('birth')) return [date, clinicStr];
  if (/^(?:Date|Place|Dated):/i.test(plain.trim()) && !has('birth')) {
    const q: string[] = [];
    if (has('date:') || has('dated:')) q.push(date);
    if (has('place:')) q.push(clinicStr);
    if (q.length > 0) return q;
  }

  if (has('date of birth') || has('of birth (dd-mm-yyyy)')) {
    const dob = compactDob(fields.dob);
    if (dob) return [dob];
  }

  if (has('requested the clinic') && has('name and address of clinic')) {
    return [clinicStr, ''];
  }

  return null;
}

function replaceParaInnerText(para: string, newText: string): string {
  const start = para.indexOf('>') + 1;
  const end = para.lastIndexOf('</w:p>');
  if (start <= 0 || end <= start) return para;
  const pPrMatch = para.match(/<w:pPr[\s\S]*?<\/w:pPr>/);
  const pPr = pPrMatch ? pPrMatch[0] : '';
  const rPrMatch = para.match(/<w:r\b[^>]*>(\s*<w:rPr[\s\S]*?<\/w:rPr>)/);
  const rPr = rPrMatch ? rPrMatch[1] : '';
  return `${para.slice(0, start)}${pPr}<w:r>${rPr}<w:t xml:space="preserve">${escapeXml(newText)}</w:t></w:r>${para.slice(end)}`;
}

export function applyEllipsisAndBlankFills(
  xml: string,
  fields: ConsentFillFields,
  clinic: ConsentClinicProfile
): string {
  if (!xml) return xml;
  let out = applyForm12LabelInserts(xml, fields, clinic);

  const wife = (fields.patientName || '').trim();
  const husband = (fields.partnerName || '').trim();

  out = out.replace(/<w:p\b[^>]*(?<!\/)>[\s\S]*?<\/w:p>/g, (para) => {
    const plain = normalizePlainText(para);
    if (!plain) return para;
    const hasEllipsis = plain.includes('\u2026');
    const hasDotBlank = /\.{4,}/.test(plain);
    const hasUnder = /_{4,}/.test(plain);
    const endorsement =
      /explained to/i.test(plain) &&
      (/signing this consent/i.test(plain) || /details and implications/i.test(plain)) &&
      (plain.includes('_') || plain.includes('.') || hasEllipsis);

    if (!hasEllipsis && !hasDotBlank && !hasUnder && !endorsement) return para;

    if (endorsement && (wife || husband)) {
      const couple = husband && wife ? `${wife} and ${husband}` : wife || husband;
      let filled = plain.replace(/explained to[\s._\u2026]{3,}and\s*the details/gi, `explained to ${couple} the details`);
      filled = filled.replace(/personally explained to[\s._\u2026]{3,}and[\s._\u2026]{3,}/gi, `personally explained to ${wife} and ${husband} `);
      filled = filled.replace(/explained to[\s._\u2026]{3,}and[\s._\u2026]{3,}/gi, `explained to ${wife} and ${husband} `);
      if (filled !== plain) return replaceParaInnerText(para, filled.trim());
    }

    const queue = buildReplacementQueue(plain, fields, clinic);
    if (!queue || queue.length === 0) return para;

    let idx = 0;
    let newPlain = plain.replace(/(?:\u2026{2,}|\.{4,}|_{4,})(?:\s*\(\s*specify[^)]*\))?/gi, (m) => {
      if (idx >= queue.length) return m;
      const val = (queue[idx++] || '').trim();
      if (!val) return m;
      return ` ${val} `;
    });

    for (const rawVal of queue) {
      const v = (rawVal || '').trim();
      if (!v) continue;
      const esc = v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      newPlain = newPlain.replace(new RegExp(`${esc}\\s*[._\\u2026-]{2,}`, 'gi'), v);
      newPlain = newPlain.replace(new RegExp(`${esc}\\s*\\(\\s*specify[^)]*\\)`, 'gi'), v);
      newPlain = newPlain.replace(new RegExp(`${esc}\\s*\\(\\s*Name and address of clinic\\s*\\)`, 'gi'), v);
      newPlain = newPlain.replace(new RegExp(`${esc}\\s*\\(\\s*Name and address\\s*\\)`, 'gi'), v);
      newPlain = newPlain.replace(new RegExp(`${esc}\\s*\\(\\s*name of clinic\\s*\\)`, 'gi'), v);
    }

    if (newPlain === plain) return para;
    if (plain.length > 0 && !/\s/.test(plain[0])) newPlain = newPlain.trimStart();
    return replaceParaInnerText(para, newPlain.replace(/\s{2,}/g, ' ').trim());
  });

  return out;
}
