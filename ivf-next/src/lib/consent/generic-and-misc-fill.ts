import type { ConsentClinicProfile } from '@/lib/services-server/consent.service';
import { applySmartMiscFormsFill } from './misc-forms-fill';
import {
  buildClinicNameAddress,
  buildCoupleSignatureLine,
  buildIndoorSmartUhidLine,
  buildModuleLabelRules,
  buildNameAddress,
  compactDob,
  type ConsentFillFields,
  escapeXml,
  formatConsentDate,
  normalizeAddress,
  paragraphIsLabelOnly,
  paragraphPlainText,
  rebuildWholeParagraph,
  resolveDoctorWithoutTitle,
  resolveDoctorWithTitle,
  splitAddress,
} from './xml-helpers';

export function applyRegexFills(xml: string, fields: ConsentFillFields, clinic: ConsentClinicProfile): string {
  if (!xml) return xml;
  const clinicStr = escapeXml(buildClinicNameAddress(clinic));
  let out = xml;

  if (clinicStr) {
    out = out.replace(
      /I\/We have requested the clinic[\s._\u2026]{4,}(?:[\s._\u2026]{4,})?\s*\(Name and address of clinic\)/gi,
      `I/We have requested the clinic ${clinicStr}`
    );
  }
  const wife = escapeXml((fields.patientName || '').trim());
  const husband = escapeXml((fields.partnerName || '').trim());
  if (wife && husband) {
    out = out.replace(/explained to _{8,}\s*and\s*_{8,}/gi, `explained to ${wife} and ${husband} `);
    out = out.replace(/personally explained to _{8,}\s*and\s*_{8,}/gi, `personally explained to ${wife} and ${husband} `);
  } else if (wife) {
    out = out.replace(/explained to _{10,}/gi, `explained to ${wife} `);
  }

  const indoorLine = buildIndoorSmartUhidLine(fields);
  if (indoorLine) {
    out = out.replace(/(INDOOR NO \/ smART NO:\s*)_{3,}/gi, `$1${escapeXml(indoorLine)}`);
  }
  if (fields.uhid) {
    out = out.replace(/(smART NO:\s*)_{3,}/gi, `$1${escapeXml(fields.uhid.trim())}`);
  }
  if (fields.age) {
    out = out.replace(/(Age\s*:\s*)_{2,}/gi, `$1${escapeXml(fields.age.trim())}`);
  }
  const pLine = escapeXml(buildNameAddress(fields.patientName, fields.address));
  const hLine = escapeXml(buildNameAddress(fields.partnerName, fields.address));
  if (pLine) {
    out = out.replace(/(Name\(s\) and address\(es\) of patient\s*)[\s_.]{3,}/gi, `$1${pLine}`);
    out = out.replace(/(Name and address of commissioning woman\s*)[\s_.]{3,}/gi, `$1${pLine}`);
  }
  if (hLine) {
    out = out.replace(/(Name, address and signature \(Husband\)\s*)[\s_.]{3,}/gi, `$1${hLine}`);
  }
  return out;
}

export function applyInlineLabelUnderscoreFills(
  xml: string,
  fields: ConsentFillFields,
  clinic: ConsentClinicProfile
): string {
  if (!xml) return xml;
  const blankRun = '[\\s_.\\u2026\\u00A0]{2,}';
  let out = xml;

  const dob = escapeXml(compactDob(fields.dob));
  if (dob) {
    out = out
      .replace(/Date\s+\d{1,2}-[A-Za-z]{3}-\d{2,4}\s*of Birth\s*\(DD-MM-YYYY\)\s*:/gi, `Date of Birth (DD-MM-YYYY): ${dob}`)
      .replace(/Date[\s._\u2026\u00A0]{2,}of Birth\s*\(DD-MM-YYYY\)\s*:/gi, `Date of Birth (DD-MM-YYYY): ${dob}`)
      .replace(/Date of Birth\s*\(DD-MM-YYYY\)\s*:(?!\s*\d)/gi, `Date of Birth (DD-MM-YYYY): ${dob} `);
  }

  for (const [rawLabel, val] of buildModuleLabelRules(fields, clinic)) {
    const cleanLabel = rawLabel.trim();
    if (/^(date|age)$/i.test(cleanLabel)) continue;
    const escLabel = cleanLabel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const cleanVal = escapeXml(val.trim());

    if (/doctor|art clinic/i.test(cleanLabel) && out.toLowerCase().includes(val.trim().toLowerCase())) {
      continue;
    }

    out = out.replace(new RegExp(`${escLabel}${blankRun}`, 'gi'), `${cleanLabel} ${cleanVal}`);
    out = out.replace(new RegExp(`${escLabel}\\s*:\\s*${blankRun}`, 'gi'), `${cleanLabel}: ${cleanVal}`);
  }

  const couple = buildCoupleSignatureLine(fields);
  if (couple) {
    out = out.replace(
      new RegExp(`Name and Signature of the couple \\(husband and wife\\) or Woman${blankRun}`, 'gi'),
      `Name and Signature of the couple (husband and wife) or Woman ${escapeXml(couple)}`
    );
  }
  return out;
}

export function applyArtFormParagraphFills(
  xml: string,
  fields: ConsentFillFields,
  clinic: ConsentClinicProfile
): string {
  if (!xml) return xml;
  const wife = (fields.patientName || '').trim();
  const husband = (fields.partnerName || '').trim();
  const doctorRaw = resolveDoctorWithTitle(fields, clinic);
  const doctorNoTitle = resolveDoctorWithoutTitle(fields, clinic);
  const date = formatConsentDate(fields.consentDate);
  const clinicStr = buildClinicNameAddress(clinic);
  const rules = buildModuleLabelRules(fields, clinic);

  return xml.replace(/<w:p\b[^>]*(?<!\/)>([\s\S]*?)<\/w:p>/g, (para) => {
    const plain = paragraphPlainText(para);
    if (!plain) return para;

    let filled = plain;
    if (/husband and wife/i.test(filled) && wife && husband) {
      filled = filled.replace(
        /^(?:[\s._\u2026]{3,}|[A-Za-z][^\n,]{1,80}?)\s*and\s*(?:[\s._\u2026]{3,}|[A-Za-z][^\n,]{1,80}?),\s*being husband and wife/i,
        `${wife} and ${husband}, being husband and wife`
      );
      if (doctorNoTitle) {
        filled = filled.replace(/authorize\s+Dr\.?\s*(?:Dr\.?\s*)*[\s._\u2026]{3,}/gi, `authorize Dr. ${doctorNoTitle} `);
      }
    }

    if (/explained to/i.test(filled) && (/[\u2026._]/.test(filled) || /signing this consent|andthe/i.test(filled))) {
      if (wife && husband) {
        filled = filled
          .replace(/personally explained to[\s._\u2026]{2,}(?:and[\s._\u2026]{2,})?/gi, `personally explained to ${wife} and ${husband} `)
          .replace(/explained to[\s._\u2026]{2,}(?:and[\s._\u2026]{2,})?/gi, `explained to ${wife} and ${husband} `);
      } else if (wife) {
        filled = filled.replace(/(?:personally )?explained to[\s._\u2026]{2,}/gi, `explained to ${wife} `);
      }
      if (wife) {
        filled = filled.replace(`${wife}and`, `${wife} and`).replace(`${wife} andthe`, `${wife} and the`);
      }
    }

    if (/^I\/We,/i.test(filled) && /being of legal age/i.test(filled)) {
      filled = filled.replace(/I\/We,[\s._]{6,}being/i, `I/We, ${wife} and ${husband}, being`);
    }

    if (/authorize Dr\./i.test(filled) && /inseminate/i.test(filled) && doctorNoTitle) {
      filled = filled.replace(/authorize\s+Dr\.?\s*(?:Dr\.?\s*)*[\s._]{2,}to\s+inseminate/gi, `authorize Dr. ${doctorNoTitle} to inseminate`);
    }

    if (/Dated:/i.test(filled) && !/Dated:\s*\d{1,2}[/-]/i.test(filled)) {
      filled = filled.replace(/Dated:[\s._\u2026]{2,}/gi, `Dated: ${date}`);
    }

    if (clinicStr && /Name and [Aa]ddress of (?:the )?(?:ART )?clinic/i.test(filled) && !filled.toLowerCase().includes(clinicStr.toLowerCase())) {
      filled = filled.replace(
        /Name and [Aa]ddress of (?:the )?(?:ART clinic|clinic)[\s:]*[\s._\u2026]{2,}/gi,
        `Name and Address of the ART clinic: ${clinicStr} `
      );
    }

    if (doctorRaw && /Name and Signature of the Doctor/i.test(filled) && !filled.toLowerCase().includes(doctorNoTitle.toLowerCase())) {
      filled = filled.replace(/Name and Signature of the Doctor(?!\s*:)/i, `Name and Signature of the Doctor: ${doctorRaw}`);
    }

    for (const [label, val] of rules) {
      if (paragraphIsLabelOnly(filled, label)) {
        const cleanLabel = label.replace(/:\s*$/, '').trim();
        filled = `${cleanLabel}: ${val}`;
        break;
      }
    }

    if (filled === plain) return para;
    return rebuildWholeParagraph(para, escapeXml(filled.replace(/\s{2,}/g, ' ').trim()));
  });
}

export function fillSameParagraphLabels(
  xml: string,
  fields: ConsentFillFields,
  clinic: ConsentClinicProfile
): string {
  if (!xml) return xml;
  const { line1, line2, city } = splitAddress(fields.address);
  const baseRules: Array<[string, string]> = [
    ['Name of the Patient:', fields.patientName],
    ['Name of the Patient', fields.patientName],
    ['Address line 1:', line1],
    ['Address line 1', line1],
    ['Address line 2:', line2],
    ['Address line 2', line2],
    ['City:', city],
    ['City', city],
    ['Contact Number:', fields.mobile],
    ['Contact Number', fields.mobile],
    ['Email:', fields.email],
    ['Email', fields.email],
    ['Residence Address:', normalizeAddress(fields.address)],
    ['Patient Name:', fields.patientName],
    ["Patient's name", fields.patientName],
    ['Husband/Partner Name:', fields.partnerName],
    ["Husband's/Father's name", fields.partnerName],
    ['Registration No.:', fields.registrationNo],
    ['Registration No.', fields.registrationNo],
    ['UHID:', fields.uhid],
    ['Consultant Name:', fields.referredBy || clinic.consultant1],
    ['Consultant Address:', clinic.consultantAddress],
    ['Consultant Registration No.:', clinic.consultantReg],
    ['ART Registration of Clinic No.:', clinic.artRegNo],
    ['PCPNDT Registration of the Clinic No.:', clinic.pcpndtRegNo],
    ['Name and Address of Appellant', buildNameAddress(fields.patientName, fields.address)],
    ['Date of Birth (DD-MM-YYYY):', compactDob(fields.dob)],
    ['Dated:', formatConsentDate(fields.consentDate)],
    ['Date:', formatConsentDate(fields.consentDate)],
    ...buildModuleLabelRules(fields, clinic),
  ];
  const rules = baseRules.filter(([, v]) => Boolean(v && v.trim()));

  return xml.replace(/<w:p\b[^>]*(?<!\/)>([\s\S]*?)<\/w:p>/g, (para) => {
    const plain = paragraphPlainText(para);
    if (!plain) return para;
    for (const [label, val] of rules) {
      if (paragraphIsLabelOnly(plain, label)) {
        const cleanLabel = label.replace(/:\s*$/, '').trim();
        return rebuildWholeParagraph(para, escapeXml(`${cleanLabel}: ${val.trim()}`));
      }
    }
    return para;
  });
}

export function fillParagraphsAfterLabels(
  xml: string,
  fields: ConsentFillFields,
  clinic: ConsentClinicProfile
): string {
  if (!xml) return xml;
  const rules = buildModuleLabelRules(fields, clinic);
  const paras = [...xml.matchAll(/<w:p\b[^>]*(?<!\/)>[\s\S]*?<\/w:p>|<w:p\b[^>]*\/>/g)];
  if (paras.length < 2) return xml;

  const updates = new Map<number, string>();
  const getPlain = (i: number) => (paras[i][0].endsWith('/>') ? '' : paragraphPlainText(paras[i][0]));

  for (let i = 0; i < paras.length - 1; i++) {
    const cur = getPlain(i);
    if (!cur) continue;
    const next = getPlain(i + 1);
    if (next && !/^[\s._\u2026-]+$/.test(next)) continue;
    const hit = rules.find(([label]) => paragraphIsLabelOnly(cur, label));
    if (hit && hit[1]) {
      const target = paras[i + 1][0];
      if (target.endsWith('/>')) {
        updates.set(i + 1, `<w:p><w:r><w:t xml:space="preserve">${escapeXml(hit[1])}</w:t></w:r></w:p>`);
      } else {
        updates.set(i + 1, rebuildWholeParagraph(target, escapeXml(hit[1])));
      }
    }
  }

  if (updates.size === 0) return xml;
  let out = '';
  let pos = 0;
  for (let i = 0; i < paras.length; i++) {
    const m = paras[i];
    out += xml.slice(pos, m.index);
    out += updates.get(i) ?? m[0];
    pos = (m.index || 0) + m[0].length;
  }
  out += xml.slice(pos);
  return out;
}

export function applyMiscFormsFill(
  xml: string,
  fields: ConsentFillFields,
  clinic: ConsentClinicProfile,
  sourcePath: string
): string {
  return applySmartMiscFormsFill(xml, fields, clinic, sourcePath);
}
