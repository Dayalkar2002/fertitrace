import type { ConsentClinicProfile } from '@/lib/services-server/consent.service';
import {
  buildClinicNameAddress,
  buildIndoorSmartUhidLine,
  buildNameAddress,
  buildWitnessNameAndAddress,
  compactDob,
  type ConsentFillFields,
  docPara,
  docPPr,
  docRun,
  escapeXml,
  formatConsentDate,
  getWitnessParts,
  normalizeAddress,
  normalizeAgeYears,
  normalizePlainText,
  paragraphIsLabelOnly,
  paragraphPlainText,
  rebuildWholeParagraph,
  resolveDoctorWithoutTitle,
  resolveDoctorWithTitle,
  tightenParagraph,
  TNR_10_FONTS,
  TNR_11_FONTS,
  TNR_12_FONTS,
} from './xml-helpers';

const SECT_NEXT_PAGE =
  '<w:sectPr><w:type w:val="nextPage"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1083" w:bottom="1440" w:left="1083" w:header="720" w:footer="720" w:gutter="0"/><w:cols w:space="708"/></w:sectPr>';
const SECT_END =
  '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1083" w:bottom="1440" w:left="1083" w:header="720" w:footer="720" w:gutter="0"/><w:cols w:space="708"/></w:sectPr>';
const TAB_RUN_12 = `<w:r><w:rPr>${TNR_12_FONTS}</w:rPr><w:tab/></w:r>`;

function explainedPara(
  pPr: string,
  prefix: string,
  wife: string,
  husband: string,
  suffix: string
): string {
  let inner = docRun(TNR_12_FONTS, prefix, false);
  if (wife) inner += docRun(TNR_12_FONTS, wife, true);
  if (wife && husband) inner += docRun(TNR_12_FONTS, ' and ', false);
  if (husband) inner += docRun(TNR_12_FONTS, husband, true);
  inner += docRun(TNR_12_FONTS, suffix, false);
  return docPara(pPr, inner);
}

export function applyForm14BFills(xml: string, fields: ConsentFillFields): string {
  if (!/Form\s*14B|Oocyte-Embryo Record/i.test(xml)) return xml;
  const name = (fields.patientName || '').trim();
  const aadhar = (fields.femaleAadhar || '').trim();
  const idNo = (fields.uhid || fields.registrationNo || '').trim();
  const pPrNameTab = docPPr(TNR_10_FONTS, null, 0, 40, 240, '<w:tabs><w:tab w:val="right" w:pos="9700"/></w:tabs>');
  const pPrId = docPPr(TNR_10_FONTS, 'left', 0, 100, 240);

  return xml.replace(/<w:p\b[^>]*(?<!\/)>[\s\S]*?<\/w:p>/g, (para) => {
    const plain = paragraphPlainText(para);
    if (!plain) return para;

    if (paragraphIsLabelOnly(plain, 'Patient name:') || paragraphIsLabelOnly(plain, 'Patient name')) {
      return docPara(
        pPrNameTab,
        docRun(TNR_10_FONTS, 'Patient name: ', true) +
          docRun(TNR_10_FONTS, name || '____________________________', Boolean(name)) +
          `<w:r><w:rPr>${TNR_10_FONTS}</w:rPr><w:tab/></w:r>` +
          docRun(TNR_10_FONTS, 'AADHAR card No : ', true) +
          docRun(TNR_10_FONTS, aadhar || '________________', Boolean(aadhar))
      );
    }

    if (
      aadhar &&
      ['AADHAR card No :', 'AADHAR card No:', 'AADHAR card No.', 'AADHAR card No'].some((l) =>
        paragraphIsLabelOnly(plain, l)
      )
    ) {
      return docPara(pPrId, docRun(TNR_10_FONTS, 'AADHAR card No : ', true) + docRun(TNR_10_FONTS, aadhar, true));
    }

    if (idNo && ['ID no.:', 'ID no:', 'ID no.', 'ID no'].some((l) => paragraphIsLabelOnly(plain, l))) {
      return docPara(pPrId, docRun(TNR_10_FONTS, 'ID no.: ', true) + docRun(TNR_10_FONTS, idNo, true));
    }

    return para;
  });
}

export function applyForm14AFills(xml: string, fields: ConsentFillFields): string {
  if (!/Form\s*14\s*A|For Oocyte Donors AADHAR card no/i.test(xml)) return xml;
  const aadhar = (fields.femaleAadhar || '').trim();
  if (!aadhar) return xml;
  return xml.replace(/<w:p\b[^>]*(?<!\/)>[\s\S]*?<\/w:p>/g, (para) => {
    const plain = paragraphPlainText(para);
    if (!/AADHAR card no/i.test(plain) || plain.includes(aadhar)) return para;
    return rebuildWholeParagraph(para, escapeXml(`${plain.replace(/[:.\s_]+$/g, '')}: ${aadhar}`));
  });
}

export function applyForm6Fills(xml: string, fields: ConsentFillFields, clinic: ConsentClinicProfile): string {
  const isForm6 =
    (/\bFORM\s*6\b/i.test(xml) || /I\/We have requested the clinic/i.test(xml)) &&
    /Consent Form to be Signed by the Couple or Woman/i.test(xml);
  if (!isForm6) return xml;

  const clinicStr = buildClinicNameAddress(clinic);
  const wife = (fields.patientName || '').trim();
  const husband = (fields.partnerName || '').trim();
  const doctor = resolveDoctorWithTitle(fields, clinic);
  const date = formatConsentDate(fields.consentDate);
  const { witnessName, witnessAddress } = getWitnessParts(clinic);

  const pPrCenterTitle = docPPr(TNR_12_FONTS, 'center', 0, 60, 276);
  const pPrCenterTitleLast = docPPr(TNR_12_FONTS, 'center', 0, 180, 276);
  const pPrBody = docPPr(TNR_12_FONTS, 'both', 0, 90, 280);
  const pPrBodyIndented = docPPr(TNR_12_FONTS, 'both', 0, 90, 280, '<w:ind w:left="360"/>');
  const pPrEndorse = docPPr(TNR_12_FONTS, 'center', 120, 160, 280);
  const pPrExplained = docPPr(TNR_12_FONTS, 'both', 0, 140, 280);
  const pPrCoupleSig = docPPr(TNR_12_FONTS, 'left', 0, 480, 280);
  const pPrWitnessSig = docPPr(TNR_12_FONTS, 'left', 60, 480, 280);
  const pPrDoctor = docPPr(TNR_12_FONTS, null, 20, 480, 280, '<w:tabs><w:tab w:val="right" w:pos="9740"/></w:tabs>');

  let inForm6 = false;
  let out = xml.replace(/<w:p\b[^>]*(?<!\/)>[\s\S]*?<\/w:p>/g, (para) => {
    const plain = paragraphPlainText(para);
    if (/^FORM\s+\d+\b/i.test(plain)) {
      inForm6 = /^FORM\s+6\b/i.test(plain);
      return inForm6 ? docPara(pPrCenterTitle, docRun(TNR_12_FONTS, 'FORM 6', true)) : para;
    }
    if (!inForm6 && /Consent Form to be Signed by the Couple or Woman/i.test(plain)) inForm6 = true;
    if (!inForm6) return para;

    if (/\[See rule 13/i.test(plain) && plain.length < 60) {
      return docPara(pPrCenterTitle, docRun(TNR_12_FONTS, '[See rule 13(f) (i)]', true));
    }
    if (/Consent Form to be Signed by the Couple or Woman/i.test(plain) && plain.length < 80) {
      return docPara(pPrCenterTitleLast, docRun(TNR_12_FONTS, 'Consent Form to be Signed by the Couple or Woman', true));
    }
    if (!plain) {
      const sectMatch = para.match(/<w:sectPr\b[\s\S]*?<\/w:sectPr>/);
      return sectMatch ? `<w:p><w:pPr>${sectMatch[0]}</w:pPr></w:p>` : '';
    }
    if (/I\/We have requested the clinic/i.test(plain) && /help us bear a child/i.test(plain)) {
      return docPara(
        pPrBody,
        docRun(TNR_12_FONTS, 'I/We have requested the clinic ', false) +
          (clinicStr ? docRun(TNR_12_FONTS, clinicStr, true) : '') +
          docRun(
            TNR_12_FONTS,
            ' to provide us with treatment services to help us bear a child. We understand and accept (as applicable) that:',
            false
          )
      );
    }
    if (/spontaneous ovulation can happen/i.test(plain)) {
      return docPara(
        docPPr(TNR_12_FONTS, 'both', 0, 0, 280, `<w:ind w:left="360"/>${SECT_NEXT_PAGE}`),
        docRun(
          TNR_12_FONTS,
          '(ii) there is a risk that spontaneous ovulation can happen prior to/or during the egg retrieval.',
          false
        )
      );
    }
    if (/Endorsement by the ART clinic/i.test(plain) && plain.length < 60) {
      return docPara(pPrEndorse, docRun(TNR_12_FONTS, 'Endorsement by the ART clinic', true));
    }
    if (/personally explained to/i.test(plain) && /details and implications/i.test(plain)) {
      return explainedPara(
        pPrExplained,
        'I/ we have personally explained to ',
        wife,
        husband,
        ' the details and implications of his / her / their signing this consent / approval form, and made sure to the extent humanly possible that he / she / they understand these details and implications.'
      );
    }
    if (/This consent would hold good/i.test(plain) && plain.length < 120) {
      return docPara(
        docPPr(TNR_12_FONTS, 'both', 0, 180, 280),
        docRun(TNR_12_FONTS, 'This consent would hold good for all the cycles performed at the clinic.', false)
      );
    }
    if (/Name and Signature of the couple|Name and Signature \(of the couple\)/i.test(plain)) {
      let blocks = '';
      if (husband) {
        blocks += docPara(
          pPrCoupleSig,
          docRun(TNR_12_FONTS, 'Name and Signature (of the couple) Husband: ', false) +
            docRun(TNR_12_FONTS, `${husband} (Husband):`, true)
        );
      }
      if (wife || !husband) {
        blocks += docPara(
          pPrCoupleSig,
          docRun(TNR_12_FONTS, 'Name and Signature (of the couple) wife or Woman: ', false) +
            (wife ? docRun(TNR_12_FONTS, `${wife} (Wife):`, true) : '')
        );
      }
      return blocks;
    }
    if (/Witness from the Clinic/i.test(plain) && /Name/i.test(plain) && /Address/i.test(plain)) {
      return (
        docPara(
          docPPr(TNR_12_FONTS, 'left', 0, 40, 280),
          docRun(TNR_12_FONTS, 'Name of the Witness from the Clinic: ', false) +
            docRun(TNR_12_FONTS, witnessName, true)
        ) +
        docPara(
          docPPr(TNR_12_FONTS, 'left', 0, 80, 280),
          docRun(TNR_12_FONTS, 'Address of the Witness from the Clinic: ', false) +
            docRun(TNR_12_FONTS, witnessAddress, true)
        ) +
        docPara(pPrWitnessSig, docRun(TNR_12_FONTS, 'Signature of the Witness from the Clinic:', false))
      );
    }
    if (/Name and Signature of the Doctor/i.test(plain)) {
      let blocks = docPara(
        pPrDoctor,
        docRun(TNR_12_FONTS, 'Name and Signature of the Doctor:', false) +
          TAB_RUN_12 +
          docRun(TNR_12_FONTS, doctor, true)
      );
      if (/Address of the ART/i.test(plain)) {
        blocks += docPara(
          docPPr(TNR_12_FONTS, 'both', 0, 120, 280),
          docRun(TNR_12_FONTS, 'Name /Address of the ART Clinic: ', false) + docRun(TNR_12_FONTS, clinicStr, true)
        );
      }
      return blocks;
    }
    if (/^Name\s*\/?\s*Address of the ART Clinic|^Name and Address of the ART Clinic/i.test(plain) && plain.length < 450) {
      return docPara(
        docPPr(TNR_12_FONTS, 'both', 0, 120, 280),
        docRun(TNR_12_FONTS, 'Name /Address of the ART Clinic: ', false) + docRun(TNR_12_FONTS, clinicStr, true)
      );
    }
    if (/^\s*Dated\s*:/i.test(plain) && plain.length < 80) {
      return docPara(
        docPPr(TNR_12_FONTS, 'left', 0, 0, 280),
        docRun(TNR_12_FONTS, 'Dated: ', false) + docRun(TNR_12_FONTS, date, true)
      );
    }
    if (/^\([ivx]+\)/i.test(plain.trim())) {
      return docPara(pPrBodyIndented, docRun(TNR_12_FONTS, plain.trim(), false));
    }
    return docPara(pPrBody, docRun(TNR_12_FONTS, plain.trim(), false));
  });

  out = out.replace(
    /<w:pgMar\b[^>]*\/>/g,
    '<w:pgMar w:top="1440" w:right="1083" w:bottom="1440" w:left="1083" w:header="720" w:footer="720" w:gutter="0"/>'
  );
  return out;
}

export function applyForm7Fills(xml: string, fields: ConsentFillFields, clinic: ConsentClinicProfile): string {
  const plainDoc = normalizePlainText(xml);
  const isForm7 =
    (/FORM\s*7/i.test(plainDoc) || /IUI with Husband|Husband['’]s Semen/i.test(plainDoc)) &&
    !/FORM\s*8/i.test(plainDoc);
  if (!isForm7) return xml;

  const wife = (fields.patientName || '').trim();
  const husband = (fields.partnerName || '').trim();
  const doctor = resolveDoctorWithTitle(fields, clinic);
  const doctorNoTitle = resolveDoctorWithoutTitle(fields, clinic);
  const clinicStr = buildClinicNameAddress(clinic);
  const witness = buildWitnessNameAndAddress(clinic);
  const date = formatConsentDate(fields.consentDate);

  return xml.replace(/<w:p\b[^>]*(?<!\/)>[\s\S]*?<\/w:p>/g, (para) => {
    const plain = paragraphPlainText(para);
    if (!plain) return para;
    let filled = plain;

    if (/being husband and wife/i.test(filled) && /authorize Dr\./i.test(filled)) {
      if (husband && wife && !filled.toLowerCase().includes(husband.toLowerCase())) {
        filled = filled.replace(/^[\s._\u2026]{4,}and[\s._\u2026]{4,}/i, `${husband} and ${wife}`);
      } else if (wife && !filled.toLowerCase().includes(wife.toLowerCase())) {
        filled = filled.replace(/^[\s._\u2026]{4,}and[\s._\u2026]{4,}/i, `${wife} and `);
      }
      if (doctorNoTitle && !filled.toLowerCase().includes(doctorNoTitle.toLowerCase())) {
        filled = filled.replace(/authorize Dr\.?[\s._\u2026]{2,}/gi, `authorize Dr. ${doctorNoTitle} `);
      }
    }

    if (/personally explained to/i.test(filled) && (/[\u2026._]/.test(filled) || /explained to\s+and/i.test(filled))) {
      if (wife && husband) {
        filled = filled
          .replace(/personally explained to[\s._\u2026-]{0,}and\s*(?:the\s*)?details/gi, `personally explained to ${wife} and ${husband} the details`)
          .replace(/personally explained to[\s._\u2026-]{2,}and[\s._\u2026-]{0,}/gi, `personally explained to ${wife} and ${husband} `);
      } else if (wife) {
        filled = filled.replace(/personally explained to[\s._\u2026-]{2,}(?:and[\s._\u2026-]{0,})?/gi, `personally explained to ${wife} `);
      }
    }

    if (wife && paragraphIsLabelOnly(filled, 'Wife:')) filled = `Wife: ${wife}`;
    if (husband && paragraphIsLabelOnly(filled, 'Signature of intending couple Husband:')) {
      filled = `Signature of intending couple Husband: ${husband}`;
    }
    if (husband && paragraphIsLabelOnly(filled, '(Husband)')) filled = `(Husband) ${husband}`;
    if (wife && paragraphIsLabelOnly(filled, '(Wife)')) filled = `(Wife) ${wife}`;

    if (witness && paragraphIsLabelOnly(filled, 'Name, Address and Signature of the Witness from the clinic')) {
      filled = `Name, Address and Signature of the Witness from the clinic: ${witness}`;
    }

    if (/Name and Signature of the Doctor/i.test(filled) && /Name and Address of the ART clinic/i.test(filled)) {
      let rebuilt = `Name and Signature of the Doctor: ${doctor}  Name and Address of the ART clinic: ${clinicStr}`;
      if (/Dated/i.test(filled)) rebuilt += `  Dated: ${date}`;
      filled = rebuilt;
    } else if (/Doctor/i.test(filled) && paragraphIsLabelOnly(filled, 'Name and Signature of the Doctor')) {
      if (doctor) filled = `Name and Signature of the Doctor: ${doctor}`;
    } else if (/Address of the ART clinic/i.test(filled) && paragraphIsLabelOnly(filled, 'Name and Address of the ART clinic')) {
      if (clinicStr) filled = `Name and Address of the ART clinic: ${clinicStr}`;
    } else if (paragraphIsLabelOnly(filled, 'Dated') || paragraphIsLabelOnly(filled, 'Dated:')) {
      filled = `Dated: ${date}`;
    }

    if (filled === plain) return para;
    return rebuildWholeParagraph(para, escapeXml(filled));
  });
}

export function applyForm8Fills(xml: string, fields: ConsentFillFields, clinic: ConsentClinicProfile): string {
  const plainDoc = normalizePlainText(xml);
  const isForm8 =
    (/FORM\s*[-–]?\s*8\b|Intrauterine Insemination with Donor Semen|IUI with Donor/i.test(plainDoc)) &&
    !/FORM\s*7\b|Husband['’]s Semen/i.test(plainDoc);
  if (!isForm8) return xml;

  const wife = (fields.patientName || '').trim();
  const husband = (fields.partnerName || '').trim();
  const couple = wife && husband ? `${wife} and ${husband}` : wife || husband;
  const doctor = resolveDoctorWithTitle(fields, clinic);
  const doctorNoTitle = resolveDoctorWithoutTitle(fields, clinic);
  const clinicStr = buildClinicNameAddress(clinic);
  const artReg = (clinic.artRegNo || '').trim();
  const witness = buildWitnessNameAndAddress(clinic);
  const date = formatConsentDate(fields.consentDate);

  return xml.replace(/<w:p\b[^>]*(?<!\/)>[\s\S]*?<\/w:p>/g, (para) => {
    const plain = paragraphPlainText(para);
    if (!plain) return para;
    let filled = plain;

    if (/being of legal age/i.test(filled) && /authorize Dr\./i.test(filled)) {
      if (couple && !filled.toLowerCase().includes(couple.toLowerCase())) {
        filled = filled.replace(/I\/We,\s*[._\u2026-]{3,}\s*being of legal age/gi, `I/We, ${couple} being of legal age`);
      }
      if (doctorNoTitle && !filled.toLowerCase().includes(doctorNoTitle.toLowerCase())) {
        filled = filled.replace(/authorize Dr\.?\s*[._\u2026-]{2,}\s*/gi, `authorize Dr. ${doctorNoTitle} `);
      }
    }

    if (husband && /^Signed:\s*\(Husband\)$/i.test(filled.trim())) {
      filled = `Signed: (Husband) ${husband}`;
    }

    if (artReg && /valid registration no/i.test(filled) && !filled.includes(artReg)) {
      filled = filled
        .replace(/valid registration no\s*[._\u2026\s-]{0,}\)/gi, `valid registration no ${artReg})`)
        .replace(/valid registration no\)/gi, `valid registration no ${artReg})`);
    }

    if (/personally explained to/i.test(filled) && (/[\u2026._]/.test(filled) || /explained to\s+and/i.test(filled))) {
      if (wife && husband) {
        filled = filled
          .replace(/personally explained to[\s._\u2026-]{0,}and\s*(?:the\s*)?details/gi, `personally explained to ${wife} and ${husband} the details`)
          .replace(/personally explained to[\s._\u2026-]{2,}and[\s._\u2026-]{0,}/gi, `personally explained to ${wife} and ${husband} `);
      } else if (wife) {
        filled = filled.replace(/personally explained to[\s._\u2026-]{2,}(?:and[\s._\u2026-]{0,})?/gi, `personally explained to ${wife} `);
      }
    }

    if (witness && paragraphIsLabelOnly(filled, 'Name, Address and Signature of the Witness from the Clinic')) {
      filled = `Name, Address and Signature of the Witness from the Clinic: ${witness}`;
    }

    if (/Name and Signature of the Doctor/i.test(filled) && /Name and Address of the ART clinic/i.test(filled)) {
      let rebuilt = `Name and Signature of the Doctor: ${doctor}  Name and Address of the ART clinic: ${clinicStr}`;
      if (/Dated/i.test(filled)) rebuilt += `  Dated: ${date}`;
      filled = rebuilt;
    } else if (/Doctor/i.test(filled) && paragraphIsLabelOnly(filled, 'Name and Signature of the Doctor')) {
      if (doctor) filled = `Name and Signature of the Doctor: ${doctor}`;
    } else if (/Address of the ART clinic/i.test(filled) && paragraphIsLabelOnly(filled, 'Name and Address of the ART Clinic')) {
      if (clinicStr) filled = `Name and Address of the ART clinic: ${clinicStr}`;
    } else if (paragraphIsLabelOnly(filled, 'Dated') || /^Dated:\s*[._\u2026-]*$/i.test(filled)) {
      filled = `Dated: ${date}`;
    }

    if (filled === plain) return para;
    return rebuildWholeParagraph(para, escapeXml(filled));
  });
}

export function applyForm9Fills(xml: string, fields: ConsentFillFields, clinic: ConsentClinicProfile): string {
  const isForm9 =
    /Consent for Freezing of Embryos/i.test(xml) ||
    (/\bFORM\s*9\b/i.test(xml) && /Freezing of Embryos/i.test(xml));
  if (!isForm9) return xml;

  const clinicStr = buildClinicNameAddress(clinic);
  const wife = (fields.patientName || '').trim();
  const husband = (fields.partnerName || '').trim();
  const addr = normalizeAddress(fields.address);
  const doctor = resolveDoctorWithTitle(fields, clinic);
  const date = formatConsentDate(fields.consentDate);
  const { witnessName, witnessAddress } = getWitnessParts(clinic);

  const pPrCenterTitle = docPPr(TNR_12_FONTS, 'center', 0, 50, 276);
  const pPrCenterLast = docPPr(TNR_12_FONTS, 'center', 0, 180, 276);
  const pPrBody = docPPr(TNR_12_FONTS, 'both', 0, 80, 290);
  const pPrBodyGap = docPPr(TNR_12_FONTS, 'both', 0, 140, 290);
  const pPrSub = docPPr(TNR_12_FONTS, 'both', 40, 90, 290);
  const pPrLeft = docPPr(TNR_12_FONTS, 'left', 0, 50, 290);
  const pPrSignedW = docPPr(TNR_12_FONTS, null, 80, 480, 290, '<w:tabs><w:tab w:val="right" w:pos="9740"/></w:tabs>');
  const pPrEndorse = docPPr(TNR_12_FONTS, 'center', 0, 160, 290);
  const pPrExplained = docPPr(TNR_12_FONTS, 'both', 0, 180, 290);
  const pPrWitnessSig = docPPr(TNR_12_FONTS, 'left', 80, 480, 290);
  const pPrDoctor = docPPr(TNR_12_FONTS, null, 20, 480, 290, '<w:tabs><w:tab w:val="right" w:pos="9740"/></w:tabs>');

  let inForm9 = false;
  let seenWifeHeading = false;

  let out = xml.replace(/<w:p\b[^>]*(?<!\/)>[\s\S]*?<\/w:p>/g, (para) => {
    const plain = paragraphPlainText(para);
    if (/^FORM\s+\d+\b/i.test(plain)) {
      inForm9 = /^FORM\s+9\b/i.test(plain);
      seenWifeHeading = false;
      return inForm9 ? docPara(pPrCenterTitle, docRun(TNR_12_FONTS, 'FORM 9', true)) : para;
    }
    if (!inForm9 && /Consent for Freezing of Embryos/i.test(plain)) inForm9 = true;
    if (!inForm9) return para;

    if (/\[See rule 13/i.test(plain) && plain.length < 60) {
      return docPara(pPrCenterTitle, docRun(TNR_12_FONTS, '[See rule 13 (f) (iv)]', true));
    }
    if (/Consent for Freezing of Embryos/i.test(plain) && plain.length < 80) {
      return docPara(pPrCenterLast, docRun(TNR_12_FONTS, 'Consent for Freezing of Embryos', true));
    }
    if (!plain) {
      const s = para.match(/<w:sectPr\b[\s\S]*?<\/w:sectPr>/);
      return s ? `<w:p><w:pPr>${s[0]}</w:pPr></w:p>` : '';
    }
    if (/^I\/We,[\s._\u2026-]{2,}and$/i.test(plain) || (/I\/We,/i.test(plain) && /\band$/i.test(plain) && plain.length < 120)) {
      return '';
    }
    if (/consent to freezing of the embryos/i.test(plain)) {
      return docPara(
        pPrBodyGap,
        docRun(TNR_12_FONTS, 'I/We, ', false) +
          docRun(TNR_12_FONTS, wife, true) +
          docRun(TNR_12_FONTS, ' and ', false) +
          docRun(TNR_12_FONTS, husband, true) +
          docRun(TNR_12_FONTS, ', consent to freezing of the embryos that have resulted out of ART with sperm of ', false) +
          docRun(TNR_12_FONTS, husband, true) +
          docRun(TNR_12_FONTS, ' & oocyte of ', false) +
          docRun(TNR_12_FONTS, wife, true) +
          docRun(
            TNR_12_FONTS,
            '. I/We understand that the embryos would be normally kept frozen for ________ years. If we wish to extend this period, I/we would let you (the ART clinic) know at least six months ahead of time. If you do not hear from us before that time, you will be free to (a) use them for research purposes; or (b) discard and destroy them off. I/ We also understand that some of the embryos may not survive the subsequent thaw and that frozen embryo-replaced cycles have a lower pregnancy rate than when fresh embryos are transferred.',
            false
          )
      );
    }
    if (/^\*Husband$/i.test(plain)) return docPara(pPrSub, docRun(TNR_12_FONTS, '*Husband', true));
    if (/\*Wife/i.test(plain) && /woman/i.test(plain) && plain.length < 40) {
      seenWifeHeading = true;
      return docPara(pPrSub, docRun(TNR_12_FONTS, '*Wife / woman', true));
    }
    if (/Handed over to my wife/i.test(plain)) {
      return docPara(
        pPrBody,
        docRun(TNR_12_FONTS, 'Handed over to my wife / ', false) +
          docRun(TNR_12_FONTS, buildNameAddress(wife, addr), true)
      );
    }
    if (/To be handed over to my husband/i.test(plain)) {
      return docPara(
        pPrBody,
        docRun(TNR_12_FONTS, 'To be handed over to my husband / ', false) +
          docRun(TNR_12_FONTS, buildNameAddress(husband, addr), true)
      );
    }
    if (/^Signed:/i.test(plain) && /Dated:/i.test(plain) && plain.length < 240) {
      if (!seenWifeHeading) {
        return (
          docPara(docPPr(TNR_12_FONTS, 'left', 80, 480, 290), docRun(TNR_12_FONTS, 'Signed:', false)) +
          docPara(
            docPPr(TNR_12_FONTS, 'left', 0, 120, 290),
            docRun(TNR_12_FONTS, 'Dated: ', false) + docRun(TNR_12_FONTS, date, true)
          )
        );
      }
      return docPara(
        pPrSignedW,
        docRun(TNR_12_FONTS, 'Signed:', false) +
          TAB_RUN_12 +
          docRun(TNR_12_FONTS, 'Dated: ', false) +
          docRun(TNR_12_FONTS, date, true)
      );
    }
    if (/Name, Address (?:and|&) Signature of the couple/i.test(plain)) {
      return (
        docPara(pPrLeft, docRun(TNR_12_FONTS, 'Name of the couple/woman/ Wife: ', false) + docRun(TNR_12_FONTS, wife, true)) +
        docPara(pPrLeft, docRun(TNR_12_FONTS, 'Name of the couple/Husband: ', false) + docRun(TNR_12_FONTS, husband, true)) +
        docPara(docPPr(TNR_12_FONTS, 'left', 0, 80, 290), docRun(TNR_12_FONTS, 'Address: ', false) + docRun(TNR_12_FONTS, addr, true)) +
        docPara(docPPr(TNR_12_FONTS, 'left', 60, 0, 290, SECT_NEXT_PAGE), docRun(TNR_12_FONTS, 'Signatures:', false))
      );
    }
    if (/Endorsement by the ART Clinic/i.test(plain) && plain.length < 80) {
      return docPara(pPrEndorse, docRun(TNR_12_FONTS, 'Endorsement by the ART Clinic', true));
    }
    if (/^I\/\s*we have personally explained to[\s._\u2026-]{2,}and$/i.test(plain)) return '';
    if (/the details and implications/i.test(plain) && (/personally explained/i.test(plain) || /^[\s._\u2026-]{2,}/.test(plain))) {
      return explainedPara(
        pPrExplained,
        'I/ we have personally explained to ',
        wife,
        husband,
        ' the details and implications of his / her / their signing this consent / approval form, and made sure to the extent humanly possible that he / she / they understand these details and implications.'
      );
    }
    if (/Witness from the Clinic/i.test(plain) && /Name/i.test(plain) && /Address/i.test(plain)) {
      return (
        docPara(pPrLeft, docRun(TNR_12_FONTS, 'Name of the Witness from the Clinic: ', false) + docRun(TNR_12_FONTS, witnessName, true)) +
        docPara(docPPr(TNR_12_FONTS, 'left', 0, 80, 290), docRun(TNR_12_FONTS, 'Address of the Witness from the Clinic: ', false) + docRun(TNR_12_FONTS, witnessAddress, true)) +
        docPara(pPrWitnessSig, docRun(TNR_12_FONTS, 'Signature of the Witness from the Clinic:', false))
      );
    }
    if (/^Name and Signature of the Doctor/i.test(plain) && !/Address of the ART/i.test(plain)) {
      return docPara(
        pPrDoctor,
        docRun(TNR_12_FONTS, 'Name and Signature of the Doctor:', false) + TAB_RUN_12 + docRun(TNR_12_FONTS, doctor, true)
      );
    }
    if (/^Name and Address of the ART [Cc]linic/i.test(plain)) {
      return docPara(
        docPPr(TNR_12_FONTS, 'both', 0, 100, 290),
        docRun(TNR_12_FONTS, 'Name and Address of the ART Clinic: ', false) + docRun(TNR_12_FONTS, clinicStr, true)
      );
    }
    if (/^\s*Dated:/i.test(plain) && plain.length < 80) {
      return docPara(
        docPPr(TNR_12_FONTS, 'left', 0, 100, 290),
        docRun(TNR_12_FONTS, 'Dated: ', false) + docRun(TNR_12_FONTS, date, true)
      );
    }
    if (/respond to a request for information from clinic within 90 days/i.test(plain)) {
      return docPara(docPPr(TNR_12_FONTS, 'both', 0, 0, 290, SECT_NEXT_PAGE), docRun(TNR_12_FONTS, plain, false));
    }
    return tightenParagraph(para);
  });

  out = out.replace(
    /<w:pgMar\b[^>]*\/>/g,
    '<w:pgMar w:top="1440" w:right="1083" w:bottom="1440" w:left="1083" w:header="720" w:footer="720" w:gutter="0"/>'
  );
  return out;
}

export function applyForm10Fills(xml: string, fields: ConsentFillFields, clinic: ConsentClinicProfile): string {
  const isForm10 =
    /Consent for Freezing of Gametes/i.test(xml) ||
    (/\bFORM\s*10\b/i.test(xml) && /Gametes/i.test(xml));
  if (!isForm10) return xml;

  const clinicStr = buildClinicNameAddress(clinic);
  const wife = (fields.patientName || '').trim();
  const husband = (fields.partnerName || '').trim();
  const addr = normalizeAddress(fields.address);
  const doctor = resolveDoctorWithTitle(fields, clinic);
  const date = formatConsentDate(fields.consentDate);
  const { witnessName, witnessAddress } = getWitnessParts(clinic);

  const pPrCenterTitle = docPPr(TNR_12_FONTS, 'center', 0, 60, 276);
  const pPrCenterLast = docPPr(TNR_12_FONTS, 'center', 0, 220, 276);
  const pPrBody = docPPr(TNR_12_FONTS, 'both', 0, 120, 320);
  const pPrLeft = docPPr(TNR_12_FONTS, 'left', 0, 80, 320);
  const pPrSub = docPPr(TNR_12_FONTS, 'both', 60, 140, 320);
  const pPrEndorse = docPPr(TNR_12_FONTS, 'center', 0, 200, 320);
  const pPrExplained = docPPr(TNR_12_FONTS, 'both', 0, 260, 320);
  const pPrSigned = docPPr(TNR_12_FONTS, null, 200, 480, 320, '<w:tabs><w:tab w:val="right" w:pos="9740"/></w:tabs>');
  const pPrWitnessSig = docPPr(TNR_12_FONTS, 'left', 140, 480, 320);
  const pPrDoctor = docPPr(TNR_12_FONTS, null, 40, 480, 320, '<w:tabs><w:tab w:val="right" w:pos="9740"/></w:tabs>');

  let inForm10 = false;
  let inEndorsement = false;

  return xml.replace(/<w:p\b[^>]*(?<!\/)>[\s\S]*?<\/w:p>/g, (para) => {
    const plain = paragraphPlainText(para);
    if (/^FORM\s+\d+\b/i.test(plain)) {
      inForm10 = /^FORM\s+10\b/i.test(plain);
      inEndorsement = false;
      return inForm10 ? docPara(pPrCenterTitle, docRun(TNR_12_FONTS, 'FORM 10', true)) : para;
    }
    if (!inForm10 && /Consent for Freezing of Gametes/i.test(plain)) {
      inForm10 = true;
      inEndorsement = false;
    }
    if (!inForm10) return para;

    if (/\[See rule 13/i.test(plain) && plain.length < 60) {
      return docPara(pPrCenterTitle, docRun(TNR_12_FONTS, '[See rule 13 (f) (v)]', true));
    }
    if (/Consent for Freezing of Gametes/i.test(plain) && plain.length < 80) {
      return docPara(pPrCenterLast, docRun(TNR_12_FONTS, 'Consent for Freezing of Gametes/Sperm/Oocytes', true));
    }
    if (!plain) {
      const s = para.match(/<w:sectPr\b[\s\S]*?<\/w:sectPr>/);
      return s ? `<w:p><w:pPr>${s[0]}</w:pPr></w:p>` : '';
    }
    if (/consent to freezing of/i.test(plain) && /gametes would be normally/i.test(plain)) {
      const named = Boolean(wife || husband);
      let inner = docRun(TNR_12_FONTS, named ? 'I/We, ' : 'I/We ', false);
      if (wife && husband) inner += docRun(TNR_12_FONTS, wife, true) + docRun(TNR_12_FONTS, ' and ', false) + docRun(TNR_12_FONTS, husband, true);
      else if (wife || husband) inner += docRun(TNR_12_FONTS, wife || husband, true);
      inner += docRun(TNR_12_FONTS, `${named ? ', ' : ''}consent to freezing of my `, false) + docRun(TNR_12_FONTS, 'Sperm/Oocyte', true);
      if (clinicStr) inner += docRun(TNR_12_FONTS, ' at ', false) + docRun(TNR_12_FONTS, clinicStr, true);
      inner += docRun(
        TNR_12_FONTS,
        ', We understand that the gametes would be normally kept frozen for ten years. In the exceptional circumstances If I/we wish to extend this period, we would let the ART clinic ',
        false
      );
      if (clinicStr) inner += docRun(TNR_12_FONTS, clinicStr, true);
      inner += docRun(
        TNR_12_FONTS,
        ', know at least six months ahead of time. If you do not hear from us before that time, you will be free to (a) use them for research purposes; or (b) discard and destroy them off. We also understand that sometimes the quality of these sperm/oocytes may decrease on subsequent thaw and that frozen gametes may have a lower pregnancy rate than when fresh gametes are transferred.',
        false
      );
      return docPara(docPPr(TNR_12_FONTS, 'both', 0, 180, 320), inner);
    }
    if (/\*Wife/i.test(plain) && /unforeseen/i.test(plain)) {
      return (
        docPara(pPrSub, docRun(TNR_12_FONTS, '*Wife/Woman', true)) +
        docPara(pPrBody, docRun(TNR_12_FONTS, 'In the unforeseen event of my death, I would like the gametes', false)) +
        docPara(pPrBody, docRun(TNR_12_FONTS, 'To perish', false))
      );
    }
    if (/handed over to my wife/i.test(plain)) {
      return docPara(pPrBody, docRun(TNR_12_FONTS, 'To be handed over to my wife/ ', false) + docRun(TNR_12_FONTS, wife, true));
    }
    if (/handed over to my husband/i.test(plain)) {
      return docPara(pPrBody, docRun(TNR_12_FONTS, 'To be handed over to my husband/ ', false) + docRun(TNR_12_FONTS, husband, true));
    }
    if (/^[._\u2026\s-]*\(specify name and details\)\s*$/i.test(plain) || /^[\s._\u2026-]{3,}$/.test(plain)) return '';
    if (/^Signed:/i.test(plain) && /Dated:/i.test(plain) && !/Witness/i.test(plain) && plain.length < 220) {
      return docPara(
        pPrSigned,
        docRun(TNR_12_FONTS, 'Signed:', false) + TAB_RUN_12 + docRun(TNR_12_FONTS, 'Dated: ', false) + docRun(TNR_12_FONTS, date, true)
      );
    }
    if (/Signature of the couple\/woman\/man|Name, Address and Signature of the couple/i.test(plain)) {
      const nameLine = wife && husband ? `${wife} / ${husband}` : wife || husband;
      const pPrEnd = docPPr(TNR_12_FONTS, 'left', 200, 0, 320, SECT_NEXT_PAGE);
      if (/^Signature of the couple\/woman\/man/i.test(plain) && plain.length < 60) {
        return docPara(pPrEnd, docRun(TNR_12_FONTS, 'Signature of the couple/woman/man:', false));
      }
      return (
        docPara(pPrLeft, docRun(TNR_12_FONTS, 'Name: ', false) + docRun(TNR_12_FONTS, nameLine, true)) +
        docPara(pPrLeft, docRun(TNR_12_FONTS, 'Address: ', false) + docRun(TNR_12_FONTS, addr, true)) +
        docPara(pPrEnd, docRun(TNR_12_FONTS, 'Signature of the couple/woman/man:', false))
      );
    }
    if (/Endorsement by the ART clinic/i.test(plain) && plain.length < 80) {
      inEndorsement = true;
      return docPara(pPrEndorse, docRun(TNR_12_FONTS, 'Endorsement by the ART clinic', true));
    }
    if (/personally explained to/i.test(plain) && /details and implications/i.test(plain)) {
      return explainedPara(
        pPrExplained,
        'I/ we have personally explained to ',
        wife,
        husband,
        ' the details and implications of his / her / their signing this consent / approval form, and made sure to the extent humanly possible that he / she / they understand these details and implications.'
      );
    }
    if (/Witness from the Clinic/i.test(plain) && /Name/i.test(plain) && /Address/i.test(plain) && plain.length < 140) {
      return (
        docPara(pPrLeft, docRun(TNR_12_FONTS, 'Name: ', false) + docRun(TNR_12_FONTS, witnessName, true)) +
        docPara(pPrLeft, docRun(TNR_12_FONTS, 'Address: ', false) + docRun(TNR_12_FONTS, witnessAddress, true)) +
        docPara(pPrWitnessSig, docRun(TNR_12_FONTS, 'Signature of the Witness from the Clinic:', false))
      );
    }
    if (inEndorsement && (/^Name:\s*Mr\.\/Mrs\.\/Ms:/i.test(plain) || /^Name:\s*(?:Mr\.|Mrs\.|Ms\.|Dr\.)/i.test(plain))) {
      return docPara(pPrLeft, docRun(TNR_12_FONTS, 'Name: ', false) + docRun(TNR_12_FONTS, witnessName, true));
    }
    if (inEndorsement && /^Address:/i.test(plain) && plain.length < 250) {
      return docPara(pPrLeft, docRun(TNR_12_FONTS, 'Address: ', false) + docRun(TNR_12_FONTS, witnessAddress, true));
    }
    if (/^Name and Signature of the Doctor/i.test(plain) && plain.length < 220) {
      return docPara(pPrDoctor, docRun(TNR_12_FONTS, 'Name and Signature of the Doctor:', false) + TAB_RUN_12 + docRun(TNR_12_FONTS, doctor, true));
    }
    if (/^Name and Address of the ART [Cc]linic/i.test(plain) && plain.length < 500) {
      return docPara(docPPr(TNR_12_FONTS, 'both', 0, 100, 320), docRun(TNR_12_FONTS, 'Name and Address of the ART Clinic: ', false) + docRun(TNR_12_FONTS, clinicStr, true));
    }
    if (/Date:/i.test(plain) && /Place:/i.test(plain) && !/Birth/i.test(plain) && plain.length < 500) {
      return (
        docPara(pPrLeft, docRun(TNR_12_FONTS, 'Date: ', false) + docRun(TNR_12_FONTS, date, true)) +
        docPara(docPPr(TNR_12_FONTS, 'both', 0, 160, 320), docRun(TNR_12_FONTS, 'Place: ', false) + docRun(TNR_12_FONTS, clinicStr, true))
      );
    }
    if (/^Date:/i.test(plain) && !/Birth/i.test(plain) && plain.length < 80) {
      return docPara(pPrLeft, docRun(TNR_12_FONTS, 'Date: ', false) + docRun(TNR_12_FONTS, date, true));
    }
    if (/^Place:/i.test(plain) && plain.length < 450) {
      return docPara(docPPr(TNR_12_FONTS, 'both', 0, 160, 320), docRun(TNR_12_FONTS, 'Place: ', false) + docRun(TNR_12_FONTS, clinicStr, true));
    }
    return tightenParagraph(para);
  });
}

export function applyForm11Fills(xml: string, fields: ConsentFillFields, clinic: ConsentClinicProfile): string {
  const isForm11 =
    /Assent for Freezing of Gametes/i.test(xml) ||
    (/\bFORM\s*11\b/i.test(xml) && /Parental consent/i.test(xml));
  if (!isForm11) return xml;

  const clinicStr = buildClinicNameAddress(clinic);
  const child = (fields.patientName || '').trim();
  const parentGuardian = (fields.parentGuardian || '').trim();
  const parent = parentGuardian || (fields.partnerName || '').trim();
  const addr = normalizeAddress(fields.address);
  const doctor = resolveDoctorWithTitle(fields, clinic);
  const date = formatConsentDate(fields.consentDate);
  const { witnessName, witnessAddress } = getWitnessParts(clinic);
  const gameteType = /^(mr\.|mr |master )/i.test(child) ? 'sperm' : 'oocyte';

  const pPrCenterTitle = docPPr(TNR_12_FONTS, 'center', 0, 40, 276);
  const pPrCenterLast = docPPr(TNR_12_FONTS, 'center', 0, 220, 276);
  const pPrLeft = docPPr(TNR_12_FONTS, 'left', 0, 60, 336);
  const pPrEndorse = docPPr(TNR_12_FONTS, 'center', 0, 200, 336);
  const pPrExplained = docPPr(TNR_12_FONTS, 'both', 0, 260, 336);
  const pPrSigned = docPPr(TNR_12_FONTS, null, 200, 480, 320, '<w:tabs><w:tab w:val="right" w:pos="9740"/></w:tabs>');
  const pPrWitnessSig = docPPr(TNR_12_FONTS, 'left', 140, 480, 336);
  const pPrDoctor = docPPr(TNR_12_FONTS, null, 40, 480, 336, '<w:tabs><w:tab w:val="right" w:pos="9740"/></w:tabs>');

  let inForm11 = false;
  let inEndorsement = false;

  return xml.replace(/<w:p\b[^>]*(?<!\/)>[\s\S]*?<\/w:p>/g, (para) => {
    const plain = paragraphPlainText(para);
    if (/^FORM\s+\d+\b/i.test(plain)) {
      inForm11 = /^FORM\s+11\b/i.test(plain);
      inEndorsement = false;
      if (inForm11) {
        return (
          docPara(pPrCenterTitle, docRun(TNR_12_FONTS, 'FORM 11 (for minors)', true)) +
          docPara(pPrCenterTitle, docRun(TNR_12_FONTS, '[See rule 13 (f) (vi)]', true))
        );
      }
      return para;
    }
    if (!inForm11 && /Assent for Freezing of Gametes/i.test(plain)) inForm11 = true;
    if (!inForm11) return para;

    if (/Assent for Freezing of Gametes/i.test(plain) && plain.length < 80) {
      if (/Parental consent/i.test(plain)) {
        return (
          docPara(pPrCenterTitle, docRun(TNR_12_FONTS, 'Assent for Freezing of Gametes Sperm/Oocytes', true)) +
          docPara(pPrCenterLast, docRun(TNR_12_FONTS, 'and Parental consent', true))
        );
      }
      return docPara(pPrCenterTitle, docRun(TNR_12_FONTS, 'Assent for Freezing of Gametes Sperm/Oocytes', true));
    }
    if (/Parental consent/i.test(plain) && plain.length < 60) {
      return docPara(pPrCenterLast, docRun(TNR_12_FONTS, 'and Parental consent', true));
    }
    if (!plain) {
      const s = para.match(/<w:sectPr\b[\s\S]*?<\/w:sectPr>/);
      return s ? `<w:p><w:pPr>${s[0]}</w:pPr></w:p>` : '';
    }
    if (/consent to freezing of my/i.test(plain) && /gametes would be normally/i.test(plain)) {
      return docPara(
        docPPr(TNR_12_FONTS, 'both', 0, 240, 320),
        docRun(TNR_12_FONTS, child ? 'I, ' : 'I ', false) +
          (child ? docRun(TNR_12_FONTS, child, true) : '') +
          docRun(TNR_12_FONTS, ' consent to freezing of my ', false) +
          docRun(TNR_12_FONTS, gameteType, true) +
          docRun(
            TNR_12_FONTS,
            '. I understand that the gametes would be normally kept frozen for ten years. In the exceptional circumstances If I/my parents/legal guardian wish to extend this period, I/we would let the ART Clinic/Bank ',
            false
          ) +
          (clinicStr ? docRun(TNR_12_FONTS, clinicStr, true) : '') +
          docRun(
            TNR_12_FONTS,
            ' know at least six months ahead of time. If you do not hear from us before that time, you will be free to (a) use them for research purposes; or (b) discard and destroy them off. I/We also understand that sometimes the quality of these sperm/oocytes may decrease on subsequent thaw and that frozen gametes may have a lower pregnancy rate than when fresh gametes are used.',
            false
          )
      );
    }
    if (/^Signed:/i.test(plain) && /Dated:/i.test(plain) && !/Witness/i.test(plain) && plain.length < 220) {
      return docPara(
        pPrSigned,
        docRun(TNR_12_FONTS, 'Signed:', false) + TAB_RUN_12 + docRun(TNR_12_FONTS, 'Dated: ', false) + docRun(TNR_12_FONTS, date, true)
      );
    }
    if (/Name, address signature of parents/i.test(plain) && plain.length < 120) {
      const pPrEnd = docPPr(TNR_12_FONTS, 'left', 360, 0, 320, SECT_NEXT_PAGE);
      if (!parentGuardian) {
        return docPara(pPrEnd, docRun(TNR_12_FONTS, 'Name, address signature of parents /child/Guardian:', false));
      }
      return (
        docPara(pPrLeft, docRun(TNR_12_FONTS, 'Name of Parent / Guardian: ', false) + docRun(TNR_12_FONTS, parentGuardian, true)) +
        (addr ? docPara(docPPr(TNR_12_FONTS, 'left', 0, 120, 320), docRun(TNR_12_FONTS, 'Address: ', false) + docRun(TNR_12_FONTS, addr, true)) : '') +
        docPara(pPrEnd, docRun(TNR_12_FONTS, 'Name, address signature of parents /child/Guardian:', false))
      );
    }
    if (/Endorsement by the ART clinic/i.test(plain) && plain.length < 80) {
      inEndorsement = true;
      return docPara(pPrEndorse, docRun(TNR_12_FONTS, 'Endorsement by the ART clinic', true));
    }
    if (/personally explained to/i.test(plain) && /details and implications/i.test(plain)) {
      return explainedPara(
        pPrExplained,
        'I/ we have personally explained to ',
        child,
        parent,
        ' the details and implications of his / her / their signing this consent / approval form, and made sure to the extent humanly possible that he / she / they understand these details and implications.'
      );
    }
    if (/Witness from the Clinic/i.test(plain) && /Name/i.test(plain) && /Address/i.test(plain) && plain.length < 140) {
      return (
        docPara(pPrLeft, docRun(TNR_12_FONTS, 'Name: ', false) + docRun(TNR_12_FONTS, witnessName, true)) +
        docPara(pPrLeft, docRun(TNR_12_FONTS, 'Address: ', false) + docRun(TNR_12_FONTS, witnessAddress, true)) +
        docPara(pPrWitnessSig, docRun(TNR_12_FONTS, 'Signature of the Witness from the Clinic:', false))
      );
    }
    if (inEndorsement && (/^Name:\s*Mr\.\/Mrs\.\/Ms:/i.test(plain) || /^Name:\s*(?:Mr\.|Mrs\.|Ms\.|Dr\.)/i.test(plain))) {
      return docPara(pPrLeft, docRun(TNR_12_FONTS, 'Name: ', false) + docRun(TNR_12_FONTS, witnessName, true));
    }
    if (inEndorsement && /^Address:/i.test(plain) && !/^Address\s*:\s*-?\s*$/i.test(plain) && plain.length < 250) {
      return docPara(pPrLeft, docRun(TNR_12_FONTS, 'Address: ', false) + docRun(TNR_12_FONTS, witnessAddress, true));
    }
    if (/^Name and Signature of the Doctor/i.test(plain) && plain.length < 220) {
      return docPara(pPrDoctor, docRun(TNR_12_FONTS, 'Name and Signature of the Doctor:', false) + TAB_RUN_12 + docRun(TNR_12_FONTS, doctor, true));
    }
    if (/^Name and Address of the ART [Cc]linic/i.test(plain) && plain.length < 500) {
      return docPara(docPPr(TNR_12_FONTS, 'both', 0, 120, 336), docRun(TNR_12_FONTS, 'Name and Address of the ART Clinic: ', false) + docRun(TNR_12_FONTS, clinicStr, true));
    }
    if (/Date:/i.test(plain) && /Place:/i.test(plain) && !/Birth/i.test(plain) && plain.length < 500) {
      return (
        docPara(pPrLeft, docRun(TNR_12_FONTS, 'Date: ', false) + docRun(TNR_12_FONTS, date, true)) +
        docPara(docPPr(TNR_12_FONTS, 'both', 0, 120, 336), docRun(TNR_12_FONTS, 'Place: ', false) + docRun(TNR_12_FONTS, clinicStr, true))
      );
    }
    if (/^Date:/i.test(plain) && !/Birth/i.test(plain) && plain.length < 80) {
      return docPara(pPrLeft, docRun(TNR_12_FONTS, 'Date: ', false) + docRun(TNR_12_FONTS, date, true));
    }
    if (/^Place:/i.test(plain) && plain.length < 450) {
      return docPara(docPPr(TNR_12_FONTS, 'both', 0, 120, 336), docRun(TNR_12_FONTS, 'Place: ', false) + docRun(TNR_12_FONTS, clinicStr, true));
    }
    return tightenParagraph(para);
  });
}

export function applyForm12Fills(xml: string, fields: ConsentFillFields, clinic: ConsentClinicProfile): string {
  const isForm12 =
    (/\bFORM\s*12\b/i.test(xml) || /Consent for Oocyte Retrieval/i.test(xml)) &&
    !/Embryo Transfer/i.test(xml);
  if (!isForm12) return xml;

  const clinicStr = buildClinicNameAddress(clinic);
  const wife = (fields.patientName || '').trim();
  const husband = (fields.partnerName || '').trim();
  const patientLine = buildNameAddress(fields.patientName, fields.address);
  const doctor = resolveDoctorWithTitle(fields, clinic);
  const date = formatConsentDate(fields.consentDate);
  const { witnessName, witnessAddress } = getWitnessParts(clinic);

  const pPrCenterTitle = docPPr(TNR_12_FONTS, 'center', 0, 60, 276);
  const pPrCenterLast = docPPr(TNR_12_FONTS, 'center', 0, 200, 276);
  const pPrBody = docPPr(TNR_12_FONTS, 'both', 0, 120, 320);
  const pPrLeft = docPPr(TNR_12_FONTS, 'left', 0, 60, 320);
  const pPrSub = docPPr(TNR_12_FONTS, 'both', 60, 140, 320);
  const pPrExplained = docPPr(TNR_12_FONTS, 'both', 0, 180, 320);
  const pPrCoupleSig = docPPr(TNR_12_FONTS, 'left', 180, 480, 320);
  const pPrWitnessSig = docPPr(TNR_12_FONTS, 'left', 140, 480, 320);
  const pPrDoctor = docPPr(TNR_12_FONTS, null, 40, 480, 320, '<w:tabs><w:tab w:val="right" w:pos="9740"/></w:tabs>');
  const pPrHusbSig = docPPr(TNR_12_FONTS, null, 120, 480, 320, '<w:tabs><w:tab w:val="right" w:pos="9740"/></w:tabs>');

  let inForm12 = false;
  let seenHusband = false;
  let emittedHusbandDetails = false;

  return xml.replace(/<w:p\b[^>]*(?<!\/)>[\s\S]*?<\/w:p>/g, (para) => {
    const plain = paragraphPlainText(para);
    if (/^FORM\s+\d+\b/i.test(plain)) {
      inForm12 = /^FORM\s+12\b/i.test(plain);
      seenHusband = false;
      emittedHusbandDetails = false;
      return inForm12
        ? docPara(pPrCenterTitle, docRun(TNR_12_FONTS, 'FORM 12', true)) +
            docPara(pPrCenterTitle, docRun(TNR_12_FONTS, '[See rule 13 (f) (vii)]', true))
        : para;
    }
    if (!inForm12 && /Consent for Oocyte Retrieval/i.test(plain) && !/Embryo Transfer/i.test(plain)) {
      inForm12 = true;
      seenHusband = false;
    }
    if (!inForm12) return para;

    if (/\[See rule 13/i.test(plain) && plain.length < 100) {
      if (/Consent for Oocyte Retrieval/i.test(plain)) {
        return (
          docPara(pPrCenterTitle, docRun(TNR_12_FONTS, '[See rule 13 (f) (vii)]', true)) +
          docPara(pPrCenterLast, docRun(TNR_12_FONTS, 'Consent for Oocyte Retrieval', true))
        );
      }
      return docPara(pPrCenterTitle, docRun(TNR_12_FONTS, '[See rule 13 (f) (vii)]', true));
    }
    if (/Consent for Oocyte Retrieval/i.test(plain) && plain.length < 80) {
      return docPara(pPrCenterLast, docRun(TNR_12_FONTS, 'Consent for Oocyte Retrieval', true));
    }
    if (!plain) {
      const s = para.match(/<w:sectPr\b[\s\S]*?<\/w:sectPr>/);
      return s ? `<w:p><w:pPr>${s[0]}</w:pPr></w:p>` : '';
    }
    if (/Name\(s\) and address\(es\) of patient|Being prepared for oocyte retrieval/i.test(plain)) {
      return docPara(
        pPrBody,
        docRun(TNR_12_FONTS, 'Name(s) and address(es) of patient: ', false) +
          (patientLine ? docRun(TNR_12_FONTS, patientLine, true) : '') +
          docRun(TNR_12_FONTS, '. Name and address of the Clinic: ', false) +
          (clinicStr ? docRun(TNR_12_FONTS, clinicStr, true) : '') +
          docRun(
            TNR_12_FONTS,
            '. I have asked the Clinic named above to provide me with treatment services to help me bear a child. I consent to: 1. Being prepared for oocyte retrieval by the administration of hormones and other drugs. 2. The removal of oocytes from my ovaries under ultrasound guidance / laparoscopy. I/We had a full discussion with ',
            false
          ) +
          (doctor ? docRun(TNR_12_FONTS, doctor, true) : '') +
          docRun(
            TNR_12_FONTS,
            ' about the above procedures and the risks and complications involved and I have been given oral and written information about them. I understand and accept that the drugs that are used to stimulate the ovaries to raise oocytes have temporary side-effects like nausea, headaches and abdominal bloating. Only in a small proportion of cases, a condition called ovarian hyperstimulation occurs where there is an exaggerated ovarian response. Such cases can be identified ahead of time but only to a limited extent. Further, at times the ovarian response is poor or absent in spite of using a high dose of drugs. Under these circumstances, the treatment cycle will be cancelled.',
            false
          )
      );
    }
    if (/Signature of intending couple/i.test(plain) && plain.length < 100) {
      return docPara(pPrCoupleSig, docRun(TNR_12_FONTS, 'Signature of intending couple/ intending woman', true));
    }
    if (/Endorsement by the ART/i.test(plain) && plain.length < 80) {
      return docPara(pPrSub, docRun(TNR_12_FONTS, 'Endorsement by the ART Clinic', true));
    }
    if (/personally explained to/i.test(plain) && /details and implications/i.test(plain)) {
      return explainedPara(
        pPrExplained,
        'I / we have personally explained to ',
        wife,
        husband,
        ' the details and implications of her signing this consent / approval form, and made sure to the extent humanly possible that she understands these details and implications.'
      );
    }
    if (/^Signature of woman/i.test(plain) && plain.length < 60) {
      return docPara(docPPr(TNR_12_FONTS, 'left', 140, 0, 320, SECT_NEXT_PAGE), docRun(TNR_12_FONTS, 'Signature of woman:', false));
    }
    if (/Consent of Husband/i.test(plain) && plain.length < 100) {
      seenHusband = true;
      emittedHusbandDetails = false;
      return docPara(docPPr(TNR_12_FONTS, 'both', 80, 120, 320), docRun(TNR_12_FONTS, 'Consent of Husband (as and if applicable)', false));
    }
    if (!seenHusband) {
      if ((/Witness from the clinic/i.test(plain) && /Name/i.test(plain) && /Address/i.test(plain)) || /^Name Witness from the clinic/i.test(plain)) {
        if (/^Name Witness from the clinic/i.test(plain) && !/Signature of the Witness/i.test(plain)) {
          return docPara(pPrLeft, docRun(TNR_12_FONTS, 'Name Witness from the clinic: ', false) + docRun(TNR_12_FONTS, witnessName, true));
        }
        return (
          docPara(pPrLeft, docRun(TNR_12_FONTS, 'Name Witness from the clinic: ', false) + docRun(TNR_12_FONTS, witnessName, true)) +
          docPara(pPrLeft, docRun(TNR_12_FONTS, 'Address of Witness from the clinic:  ', false) + docRun(TNR_12_FONTS, witnessAddress, true)) +
          docPara(pPrWitnessSig, docRun(TNR_12_FONTS, 'Signature of the Witness from the clinic:', false))
        );
      }
      if (/^Address of Witness from the clinic/i.test(plain)) {
        return docPara(pPrLeft, docRun(TNR_12_FONTS, 'Address of Witness from the clinic:  ', false) + docRun(TNR_12_FONTS, witnessAddress, true));
      }
      if (/^Signature of the Witness from the clinic/i.test(plain) && plain.length < 100) {
        return docPara(pPrWitnessSig, docRun(TNR_12_FONTS, 'Signature of the Witness from the clinic:', false));
      }
      if (/Name and signature of the Doctor/i.test(plain) && plain.length < 220) {
        return docPara(pPrDoctor, docRun(TNR_12_FONTS, 'Name and Signature of the Doctor:', false) + TAB_RUN_12 + docRun(TNR_12_FONTS, doctor, true));
      }
    } else {
      if (/Name, address and signature|Witness from the clinic|^Signature \(Husband\)|^Address:|^\(?\s*Husband\s*\)?$/i.test(plain)) {
        if (emittedHusbandDetails) return '';
        emittedHusbandDetails = true;
        return (
          docPara(pPrLeft, docRun(TNR_12_FONTS, 'Name of the Witness from the clinic: ', false) + docRun(TNR_12_FONTS, witnessName, true)) +
          docPara(docPPr(TNR_12_FONTS, 'left', 0, 200, 320), docRun(TNR_12_FONTS, 'Address of the Witness from the clinic: ', false) + docRun(TNR_12_FONTS, witnessAddress, true)) +
          docPara(pPrHusbSig, docRun(TNR_12_FONTS, 'Signature (Husband):', false) + TAB_RUN_12 + docRun(TNR_12_FONTS, husband, true)) +
          docPara(docPPr(TNR_12_FONTS, 'left', 0, 220, 320), docRun(TNR_12_FONTS, 'Address: ', false) + docRun(TNR_12_FONTS, normalizeAddress(fields.address), true))
        );
      }
      if (/Doctor/i.test(plain) && plain.length < 220) {
        return docPara(pPrDoctor, docRun(TNR_12_FONTS, 'Name and signature of the Doctor:', false) + TAB_RUN_12 + docRun(TNR_12_FONTS, doctor, true));
      }
      if (/^Dated/i.test(plain) && plain.length < 80) {
        return docPara(docPPr(TNR_12_FONTS, 'left', 0, 0, 320), docRun(TNR_12_FONTS, 'Dated: ', false) + docRun(TNR_12_FONTS, date, true));
      }
    }
    return tightenParagraph(para);
  });
}

export function applyForm13Fills(xml: string, fields: ConsentFillFields, clinic: ConsentClinicProfile): string {
  const isForm13 =
    /Consent Form for the Donor of Oocytes/i.test(xml) ||
    (/\bFORM\s*13\b/i.test(xml) && /Donor of Oocytes/i.test(xml));
  if (!isForm13) return xml;

  const donorName = (fields.patientName || '').trim();
  const donorAddr = normalizeAddress(fields.address);
  const donorMob = (fields.mobile || '').trim();
  const donorAadhar = (fields.femaleAadhar || '').trim();
  const counsellor = (fields.independentCounsellor || clinic.independentCounsellor || '').trim();
  const clinicStr = buildClinicNameAddress(clinic);
  const doctor = resolveDoctorWithTitle(fields, clinic);
  const clinicianAddr = (clinic.consultantAddress || '').trim() || clinicStr;
  const date = formatConsentDate(fields.consentDate);
  const { witnessName, witnessAddress } = getWitnessParts(clinic);

  const pPrCenterTitle = docPPr(TNR_12_FONTS, 'center', 0, 60, 276);
  const pPrCenterLast = docPPr(TNR_12_FONTS, 'center', 0, 200, 276);
  const pPrBody = docPPr(TNR_12_FONTS, 'both', 0, 120, 320);
  const pPrLeft = docPPr(TNR_12_FONTS, 'left', 0, 60, 320);
  const pPrExplained = docPPr(TNR_12_FONTS, 'both', 0, 180, 320);
  const pPrWitnessSig = docPPr(TNR_12_FONTS, 'left', 140, 480, 320);
  const pPrDoctor = docPPr(TNR_12_FONTS, null, 40, 480, 320, '<w:tabs><w:tab w:val="right" w:pos="9740"/></w:tabs>');

  let inForm13 = false;
  let inEndorsement = false;

  return xml.replace(/<w:p\b[^>]*(?<!\/)>[\s\S]*?<\/w:p>/g, (para) => {
    const plain = paragraphPlainText(para);
    if (/^FORM\s+\d+\b/i.test(plain)) {
      inForm13 = /^FORM\s+13\b/i.test(plain);
      inEndorsement = false;
      return inForm13
        ? docPara(pPrCenterTitle, docRun(TNR_12_FONTS, 'FORM 13', true)) +
            docPara(pPrCenterTitle, docRun(TNR_12_FONTS, '[See rule 13 (f) (viii)]', true))
        : para;
    }
    if (!inForm13 && /Consent Form for the Donor of Oocytes/i.test(plain)) {
      inForm13 = true;
      inEndorsement = false;
    }
    if (!inForm13) return para;

    if (/\[See rule 13/i.test(plain) && plain.length < 80) {
      return docPara(pPrCenterTitle, docRun(TNR_12_FONTS, '[See rule 13 (f) (viii)]', true));
    }
    if (/Consent Form for the Donor of Oocytes/i.test(plain) && plain.length < 80) {
      return docPara(pPrCenterLast, docRun(TNR_12_FONTS, 'Consent Form for the Donor of Oocytes', true));
    }
    if (!plain) {
      const s = para.match(/<w:sectPr\b[\s\S]*?<\/w:sectPr>/);
      return s ? `<w:p><w:pPr>${s[0]}</w:pPr></w:p>` : '';
    }
    if (/AADHAR card number|donate my oocyte/i.test(plain)) {
      return docPara(
        pPrBody,
        docRun(TNR_12_FONTS, 'I, ', false) +
          (donorName ? docRun(TNR_12_FONTS, donorName, true) : docRun(TNR_12_FONTS, 'Ms./Mrs. ______________________', false)) +
          docRun(TNR_12_FONTS, ', Address ', false) +
          (donorAddr ? docRun(TNR_12_FONTS, donorAddr, true) : docRun(TNR_12_FONTS, '________________________', false)) +
          docRun(TNR_12_FONTS, ', Mobile number ', false) +
          (donorMob ? docRun(TNR_12_FONTS, donorMob, true) : docRun(TNR_12_FONTS, '__________________', false)) +
          docRun(TNR_12_FONTS, ', AADHAR card number ', false) +
          (donorAadhar ? docRun(TNR_12_FONTS, donorAadhar, true) : docRun(TNR_12_FONTS, '______________________', false)) +
          docRun(
            TNR_12_FONTS,
            ', Willingly consent to donate my oocyte to couple/individual who are unable to have a child by other means. At this stage and to the best of my knowledge I am free of any infectious diseases or genetic disorders.',
            false
          )
      );
    }
    if (/full discussion with/i.test(plain) && /clinician/i.test(plain)) {
      return docPara(
        pPrBody,
        docRun(TNR_12_FONTS, 'I have had a full discussion with ', false) +
          (doctor ? docRun(TNR_12_FONTS, doctor, true) : '') +
          (clinicianAddr ? docRun(TNR_12_FONTS, doctor ? ', ' : '', false) + docRun(TNR_12_FONTS, clinicianAddr, true) : '') +
          docRun(TNR_12_FONTS, ' (Name and address of the clinician) on ', false) +
          (date ? docRun(TNR_12_FONTS, date, true) : '') +
          docRun(TNR_12_FONTS, '.', false)
      );
    }
    if (/counselled by/i.test(plain)) {
      return docPara(
        pPrBody,
        docRun(TNR_12_FONTS, 'I have been counselled by ', false) +
          (counsellor ? docRun(TNR_12_FONTS, counsellor, true) : docRun(TNR_12_FONTS, '____________________________________________________', false)) +
          docRun(TNR_12_FONTS, ' (name and address of independent counsellor) on ', false) +
          (date ? docRun(TNR_12_FONTS, date, true) : '') +
          docRun(TNR_12_FONTS, '.', false)
      );
    }
    if (/independent counsellor/i.test(plain) && !/counselled by/i.test(plain)) return '';
    if (/drugs that are used to stimulate the ovaries/i.test(plain)) {
      return docPara(docPPr(TNR_12_FONTS, 'both', 0, 0, 320, SECT_NEXT_PAGE), docRun(TNR_12_FONTS, plain, false));
    }
    if (/^Name, address and signature of woman/i.test(plain) && plain.length < 80) {
      return (
        docPara(pPrLeft, docRun(TNR_12_FONTS, 'Name: ', false) + docRun(TNR_12_FONTS, donorName, true)) +
        docPara(docPPr(TNR_12_FONTS, 'left', 0, 200, 320), docRun(TNR_12_FONTS, 'Address: ', false) + docRun(TNR_12_FONTS, donorAddr, true)) +
        docPara(docPPr(TNR_12_FONTS, 'left', 120, 480, 320), docRun(TNR_12_FONTS, 'Signature of woman:', false))
      );
    }
    if (/Endorsement by the ART clinic/i.test(plain) && plain.length < 80) {
      inEndorsement = true;
      return docPara(docPPr(TNR_12_FONTS, 'center', 40, 160, 320), docRun(TNR_12_FONTS, 'Endorsement by the ART clinic', true));
    }
    if (/personally explained to/i.test(plain) && /details and implications/i.test(plain)) {
      return docPara(
        pPrExplained,
        docRun(TNR_12_FONTS, 'I / we have personally explained to ', false) +
          (donorName ? docRun(TNR_12_FONTS, donorName, true) : docRun(TNR_12_FONTS, '________________________', false)) +
          docRun(
            TNR_12_FONTS,
            ' the details and implications of her signing this consent / approval form, and made sure to the extent humanly possible that she understands these details and implications.',
            false
          )
      );
    }
    if (/Witness from the clinic/i.test(plain)) {
      return (
        docPara(pPrLeft, docRun(TNR_12_FONTS, 'Name of the Witness from the clinic: ', false) + docRun(TNR_12_FONTS, witnessName, true)) +
        docPara(pPrLeft, docRun(TNR_12_FONTS, 'Address of the Witness from the clinic: ', false) + docRun(TNR_12_FONTS, witnessAddress, true)) +
        docPara(pPrWitnessSig, docRun(TNR_12_FONTS, 'Signature of the Witness from the clinic:', false))
      );
    }
    if (/^Name and [Ss]ignature of the Doctor/i.test(plain)) {
      return docPara(pPrDoctor, docRun(TNR_12_FONTS, 'Name and Signature of the Doctor:', false) + TAB_RUN_12 + docRun(TNR_12_FONTS, doctor, true));
    }
    if (/^Name and address of the ART clinic/i.test(plain) && plain.length < 400) {
      return docPara(docPPr(TNR_12_FONTS, 'both', 0, 140, 320), docRun(TNR_12_FONTS, 'Name and address of the ART clinic: ', false) + docRun(TNR_12_FONTS, clinicStr, true));
    }
    if (/^Date:/i.test(plain) && plain.length < 80) {
      return docPara(docPPr(TNR_12_FONTS, 'left', 0, 140, 320), docRun(TNR_12_FONTS, 'Date: ', false) + docRun(TNR_12_FONTS, date, true));
    }
    return tightenParagraph(para);
  });
}

export function applyForm15Fills(xml: string, fields: ConsentFillFields, clinic: ConsentClinicProfile): string {
  const isForm15 =
    !/Donor of Oocytes/i.test(xml) &&
    (/Consent Form for the Donor of Sperm/i.test(xml) || (/\bFORM\s*15\b/i.test(xml) && /Donor of Sperm/i.test(xml)));
  if (!isForm15) return xml;

  const donorName = (fields.partnerName || fields.patientName || '').trim();
  const donorAddr = normalizeAddress(fields.address);
  const donorMob = (fields.mobile || '').trim();
  const donorAadhar = (fields.maleAadhar || (!fields.partnerName ? fields.femaleAadhar : '') || '').trim();
  const clinicStr = buildClinicNameAddress(clinic);
  const doctor = resolveDoctorWithTitle(fields, clinic);
  const clinicianAddr = (clinic.consultantAddress || '').trim() || clinicStr;
  const counsellor = (fields.independentCounsellor || clinic.independentCounsellor || '').trim();
  const date = formatConsentDate(fields.consentDate);
  const { witnessName, witnessAddress } = getWitnessParts(clinic);

  const pPrCenter = docPPr(TNR_12_FONTS, 'center', 0, 60, 276);
  const pPrCenterLast = docPPr(TNR_12_FONTS, 'center', 0, 220, 276);
  const pPrBody = docPPr(TNR_12_FONTS, 'both', 0, 140, 300);
  const pPrLeft = docPPr(TNR_12_FONTS, 'left', 0, 80, 300);
  const pPrEndorse = docPPr(TNR_12_FONTS, 'center', 120, 180, 300);
  const pPrExplained = docPPr(TNR_12_FONTS, 'both', 0, 200, 300);
  const pPrDoctor = docPPr(TNR_12_FONTS, null, 80, 560, 300, '<w:tabs><w:tab w:val="right" w:pos="9740"/></w:tabs>');
  const pPrWitnessSig = docPPr(TNR_12_FONTS, 'left', 100, 560, 300);

  let body = '';
  body += docPara(pPrCenter, docRun(TNR_12_FONTS, 'FORM 15', true));
  body += docPara(pPrCenter, docRun(TNR_12_FONTS, '[See rule 13 (2) (ii)]', true));
  body += docPara(pPrCenterLast, docRun(TNR_12_FONTS, 'Consent Form for the Donor of Sperm', true));

  body += docPara(
    pPrBody,
    docRun(TNR_12_FONTS, 'I, Mr. ', false) +
      docRun(TNR_12_FONTS, donorName || '______________________________', Boolean(donorName)) +
      docRun(TNR_12_FONTS, ', Address: ', false) +
      docRun(TNR_12_FONTS, donorAddr || '____________________________________', Boolean(donorAddr)) +
      docRun(TNR_12_FONTS, ', Mobile number: ', false) +
      docRun(TNR_12_FONTS, donorMob || '__________________', Boolean(donorMob)) +
      docRun(TNR_12_FONTS, ', AADHAR card number: ', false) +
      docRun(TNR_12_FONTS, donorAadhar || '______________________', Boolean(donorAadhar)) +
      docRun(
        TNR_12_FONTS,
        '. Willingly consent to donate my sperm to couple/individual who are unable to have a child by other means. At this stage and to the best of my knowledge I am free of any infectious diseases or genetic disorders.',
        false
      )
  );
  body += docPara(
    pPrBody,
    docRun(TNR_12_FONTS, 'I have had a full discussion with ', false) +
      (doctor ? docRun(TNR_12_FONTS, doctor, true) : docRun(TNR_12_FONTS, 'Dr. ________________________', false)) +
      (clinicianAddr ? docRun(TNR_12_FONTS, ', ', false) + docRun(TNR_12_FONTS, clinicianAddr, true) : '') +
      docRun(TNR_12_FONTS, ' (name and address of the clinician) on ', false) +
      docRun(TNR_12_FONTS, date || '________________', Boolean(date)) +
      docRun(TNR_12_FONTS, '.', false)
  );
  body += docPara(
    pPrBody,
    docRun(TNR_12_FONTS, 'I have been counselled by ', false) +
      docRun(TNR_12_FONTS, counsellor || '____________________________________________________', Boolean(counsellor)) +
      docRun(TNR_12_FONTS, ' (name and address of independent counsellor) on ', false) +
      docRun(TNR_12_FONTS, date || '________________', Boolean(date)) +
      docRun(TNR_12_FONTS, '.', false)
  );
  body += docPara(
    pPrBody,
    docRun(
      TNR_12_FONTS,
      '(I understand that there will be no direct or indirect contact between the recipient, and me, and my personal identity will not be disclosed to the recipient or to the child born through the use of my gamete: If applicable)',
      false
    )
  );
  body += docPara(
    pPrBody,
    docRun(TNR_12_FONTS, 'I understand that I shall have no rights whatsoever on the resulting offspring and vice versa.', false)
  );
  body += docPara(docPPr(TNR_12_FONTS, 'left', 240, 360, 300), docRun(TNR_12_FONTS, 'Signature of Donor: ________________________________________', false));
  body += docPara(pPrEndorse, docRun(TNR_12_FONTS, 'Endorsement by the ART bank', true));
  body += docPara(
    pPrExplained,
    docRun(TNR_12_FONTS, 'I/we have personally explained to ', false) +
      docRun(TNR_12_FONTS, donorName || '________________________', Boolean(donorName)) +
      docRun(TNR_12_FONTS, ' the details and implications of his signing this consent / approval form, and made sure to the extent humanly possible that he understands these details and implications.', false)
  );
  body += docPara(pPrDoctor, docRun(TNR_12_FONTS, 'Name and signature of the Doctor:', false) + TAB_RUN_12 + (doctor ? docRun(TNR_12_FONTS, doctor, true) : ''));
  body += docPara(pPrLeft, docRun(TNR_12_FONTS, 'Name of the Witness from the ART bank: ', false) + (witnessName ? docRun(TNR_12_FONTS, witnessName, true) : ''));
  body += docPara(pPrLeft, docRun(TNR_12_FONTS, 'Address of the Witness from the ART bank: ', false) + (witnessAddress ? docRun(TNR_12_FONTS, witnessAddress, true) : ''));
  body += docPara(pPrWitnessSig, docRun(TNR_12_FONTS, 'Signature of the Witness from the ART bank:', false));
  body += docPara(docPPr(TNR_12_FONTS, 'left', 0, 200, 300), docRun(TNR_12_FONTS, 'Name and address of the ART bank:', false));
  body += docPara(docPPr(TNR_12_FONTS, 'left', 0, 0, 300), docRun(TNR_12_FONTS, 'Dated: ', false) + (date ? docRun(TNR_12_FONTS, date, true) : ''));
  body += SECT_END;

  return xml.replace(/<w:body>[\s\S]*?<\/w:body>/i, `<w:body>${body}</w:body>`);
}

export function applyForm18Fills(xml: string, fields: ConsentFillFields, clinic: ConsentClinicProfile): string {
  const isForm18 =
    /CONSENT FORM FOR WITHDRAWAL/i.test(xml) ||
    (/\bFORM\s*18\b/i.test(xml) && /For Commissioning Couple/i.test(xml));
  if (!isForm18) return xml;

  const clinicStr = buildClinicNameAddress(clinic);
  const wife = (fields.patientName || '').trim();
  const husband = (fields.partnerName || '').trim();
  const wifeAge = normalizeAgeYears(fields.age);
  const wifeDob = compactDob(fields.dob);
  const partnerAge = normalizeAgeYears(fields.partnerAge || '');
  const partnerDob = compactDob(fields.partnerDob || '');
  const doctor = resolveDoctorWithTitle(fields, clinic);
  const date = formatConsentDate(fields.consentDate);
  const { witnessName, witnessAddress } = getWitnessParts(clinic);

  const chk =
    '<w:r><w:rPr><w:rFonts w:ascii="Segoe UI Symbol" w:hAnsi="Segoe UI Symbol" w:cs="Segoe UI Symbol"/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr><w:t>\u2610</w:t></w:r>';
  const pPrCenter = docPPr(TNR_12_FONTS, 'center', 0, 60, 276);
  const pPrCenterLast = docPPr(TNR_12_FONTS, 'center', 0, 240, 276);
  const pPrLeft = docPPr(TNR_12_FONTS, 'left', 0, 120, 280);
  const pPrBody = docPPr(TNR_12_FONTS, 'both', 0, 140, 280);
  const pPrOpt = docPPr(TNR_12_FONTS, 'left', 0, 140, 280, '<w:ind w:left="360" w:hanging="360"/>');
  const pPrDoctor = docPPr(TNR_12_FONTS, null, 80, 560, 280, '<w:tabs><w:tab w:val="right" w:pos="9740"/></w:tabs>');
  const pPrWitnessSig = docPPr(TNR_12_FONTS, null, 120, 560, 280, '<w:tabs><w:tab w:val="right" w:pos="9740"/></w:tabs>');

  let body = '';
  body += docPara(pPrCenter, docRun(TNR_12_FONTS, 'FORM 18', true));
  body += docPara(pPrCenter, docRun(TNR_12_FONTS, 'CONSENT FORM FOR WITHDRAWAL', true));
  body += docPara(pPrCenterLast, docRun(TNR_12_FONTS, '(For Commissioning Couple/woman)', true));

  body += docPara(
    pPrLeft,
    docRun(TNR_12_FONTS, 'Name: ', false) +
      docRun(TNR_12_FONTS, wife || '______________________________', Boolean(wife)) +
      docRun(TNR_12_FONTS, '    Age: ', false) +
      docRun(TNR_12_FONTS, wifeAge || '______ Years', Boolean(wifeAge)) +
      docRun(TNR_12_FONTS, '    DOB: ', false) +
      docRun(TNR_12_FONTS, wifeDob || '______________', Boolean(wifeDob))
  );
  body += docPara(
    docPPr(TNR_12_FONTS, 'left', 0, 220, 280),
    docRun(TNR_12_FONTS, 'Spouse Name (H/W/None): ', false) +
      docRun(TNR_12_FONTS, husband || '______________________', Boolean(husband)) +
      docRun(TNR_12_FONTS, '    Age: ', false) +
      docRun(TNR_12_FONTS, partnerAge || '______ Years', Boolean(partnerAge)) +
      docRun(TNR_12_FONTS, '    DOB: ', false) +
      docRun(TNR_12_FONTS, partnerDob || '______________', Boolean(partnerDob))
  );
  body += docPara(docPPr(TNR_12_FONTS, 'left', 0, 140, 280), docRun(TNR_12_FONTS, 'I wish to withdraw the consent given for:', true));
  body += docPara(pPrOpt, docRun(TNR_12_FONTS, '1. ART Procedure: ________________________ (Name of the procedure / treatment)  ', false) + chk);
  body += docPara(pPrOpt, docRun(TNR_12_FONTS, '2. Use of my/donor oocytes for:   ', false) + chk + docRun(TNR_12_FONTS, ' Self use    ', false) + chk + docRun(TNR_12_FONTS, ' Research purposes    ', false) + chk + docRun(TNR_12_FONTS, ' To perish', false));
  body += docPara(docPPr(TNR_12_FONTS, 'left', 0, 220, 280, '<w:ind w:left="360" w:hanging="360"/>'), docRun(TNR_12_FONTS, '3. Use of my/donor sperms for:   ', false) + chk + docRun(TNR_12_FONTS, ' Self use    ', false) + chk + docRun(TNR_12_FONTS, ' Research purposes    ', false) + chk + docRun(TNR_12_FONTS, ' To perish', false));

  body += docPara(docPPr(TNR_12_FONTS, 'left', 0, 100, 280), docRun(TNR_12_FONTS, 'Withdrawing my consent to the use or storage of my oocytes, sperm or embryos.', true));
  body += docPara(pPrBody, docRun(TNR_12_FONTS, "I am aware that by my consent to storage, I automatically consent to allow my oocytes/sperms or embryos to perish. If I withdraw my consent to the storage of embryos, and the embryos were to be used for my partner's or someone else's treatment, they will be notified of my withdrawal. I have already paid the amount due towards medical and other expenses related to stimulation of oocyte donor.", false));
  body += docPara(pPrLeft, docRun(TNR_12_FONTS, 'Specific reason for withdrawing:', false));
  body += docPara(pPrLeft, docRun(TNR_12_FONTS, '__________________________________________________________________', false));
  body += docPara(docPPr(TNR_12_FONTS, 'left', 0, 200, 280), docRun(TNR_12_FONTS, '__________________________________________________________________', false));
  body += docPara(docPPr(TNR_12_FONTS, 'left', 200, 560, 280), docRun(TNR_12_FONTS, 'Signature of patient: ________________________________________', false));
  body += docPara(docPPr(TNR_12_FONTS, 'left', 120, 0, 280, SECT_NEXT_PAGE), docRun(TNR_12_FONTS, 'Signature of spouse (Husband/Wife): ________________________________________', false));

  body += docPara(docPPr(TNR_12_FONTS, 'center', 120, 200, 280), docRun(TNR_12_FONTS, 'Endorsement by the ART clinic', true));
  body += explainedPara(
    docPPr(TNR_12_FONTS, 'both', 0, 220, 280),
    'I/We have personally explained to ',
    wife || '________________________',
    husband,
    ' the details and implications of his / her / their withdrawing this consent, and made sure to the extent humanly possible that he / she / they understand these details and implications.'
  );
  body += docPara(docPPr(TNR_12_FONTS, 'left', 0, 60, 280), docRun(TNR_12_FONTS, 'Name of the Witness from the clinic: ', false) + (witnessName ? docRun(TNR_12_FONTS, witnessName, true) : ''));
  body += docPara(docPPr(TNR_12_FONTS, 'left', 0, 80, 280), docRun(TNR_12_FONTS, 'Address of the Witness from the clinic: ', false) + (witnessAddress ? docRun(TNR_12_FONTS, witnessAddress, true) : ''));
  body += docPara(pPrWitnessSig, docRun(TNR_12_FONTS, 'Signature of the Witness from the clinic:', false) + TAB_RUN_12 + docRun(TNR_12_FONTS, '(Aadhaar No.: ____________________)', false));
  body += docPara(pPrDoctor, docRun(TNR_12_FONTS, 'Name and signature of the Doctor:', false) + TAB_RUN_12 + (doctor ? docRun(TNR_12_FONTS, doctor, true) : ''));
  body += docPara(docPPr(TNR_12_FONTS, 'both', 0, 360, 280), docRun(TNR_12_FONTS, 'Name and address of the ART clinic: ', false) + (clinicStr ? docRun(TNR_12_FONTS, clinicStr, true) : ''));
  body += docPara(docPPr(TNR_12_FONTS, 'left', 120, 400, 280), docRun(TNR_12_FONTS, 'Signature of spouse (husband/wife, if any): ________________________________________', false));
  body += docPara(docPPr(TNR_11_FONTS, 'left', 0, 60, 260), docRun(TNR_11_FONTS, '*The appropriate option may be ticked', false));
  body += docPara(docPPr(TNR_11_FONTS, 'left', 0, 180, 260), docRun(TNR_11_FONTS, '*Strike off whichever is not applicable', false));
  body += docPara(docPPr(TNR_12_FONTS, 'left', 0, 0, 280), docRun(TNR_12_FONTS, 'Date: ', false) + (date ? docRun(TNR_12_FONTS, date, true) : ''));
  body += SECT_END;

  return xml.replace(/<w:body>[\s\S]*?<\/w:body>/i, `<w:body>${body}</w:body>`);
}

export function applyFormHFills(xml: string, fields: ConsentFillFields, clinic: ConsentClinicProfile): string {
  const isFormH =
    /Surgical Extraction of Sperm/i.test(xml) ||
    (/See Rule 15\.1/i.test(xml) && /Name of male partner/i.test(xml));
  if (!isFormH) return xml;

  const wife = (fields.patientName || '').trim();
  const husband = (fields.partnerName || '').trim();
  const doctor = resolveDoctorWithTitle(fields, clinic);
  const doctorNoTitle = resolveDoctorWithoutTitle(fields, clinic);
  const clinicStr = buildClinicNameAddress(clinic);
  const witness = buildWitnessNameAndAddress(clinic);
  const date = formatConsentDate(fields.consentDate);

  return xml.replace(/<w:p\b[^>]*(?<!\/)>[\s\S]*?<\/w:p>/g, (para) => {
    const plain = paragraphPlainText(para);
    if (!plain) return para;
    let filled = plain;

    if (wife && paragraphIsLabelOnly(filled, 'Name of female partner')) filled = `Name of female partner: ${wife}`;
    if (husband && paragraphIsLabelOnly(filled, 'Name of male partner')) filled = `Name of male partner: ${husband}`;
    if (doctorNoTitle && /explained to us by/i.test(filled) && !filled.toLowerCase().includes(doctorNoTitle.toLowerCase())) {
      filled = filled.replace(/explained to us by(?:\s*Dr\.?)?[\s._\u2026\u00A0\u00AC-]{0,}/gi, `explained to us by Dr. ${doctorNoTitle} `);
    }
    if (/personally explained to/i.test(filled) && /[._\u2026]/.test(filled)) {
      if (wife && husband) {
        filled = filled.replace(/personally explained to[\s._\u2026-]{2,}and[\s._\u2026-]{2,}/gi, `personally explained to ${wife} and ${husband} `);
      } else if (wife) {
        filled = filled.replace(/personally explained to[\s._\u2026-]{2,}/gi, `personally explained to ${wife} `);
      }
    }
    if (/Signature of Female Partner/i.test(filled) && /Witness from the clinic/i.test(filled) && witness && !filled.includes(witness)) {
      filled = filled.replace(/Name,\s*address and signature\s*/gi, `Name, address and signature: ${witness} `);
    } else if (witness && paragraphIsLabelOnly(filled, 'Name, address and signature of the Witness from the clinic')) {
      filled = `Name, address and signature of the Witness from the clinic: ${witness}`;
    } else if (doctor && paragraphIsLabelOnly(filled, 'Name and signature of the Doctor')) {
      filled = `Name and signature of the Doctor: ${doctor}`;
    } else if (clinicStr && paragraphIsLabelOnly(filled, 'Name and address of the ART clinic')) {
      filled = `Name and address of the ART clinic: ${clinicStr}`;
    } else if (paragraphIsLabelOnly(filled, 'Dated') || paragraphIsLabelOnly(filled, 'Dated:')) {
      filled = `Dated: ${date}`;
    }

    if (filled === plain) return para;
    return rebuildWholeParagraph(para, escapeXml(filled));
  });
}

export function applyFormIFills(xml: string, fields: ConsentFillFields, clinic: ConsentClinicProfile): string {
  const isFormI =
    (/Oocyte Retrieval \/ Embryo Transfer|commissioning person/i.test(xml) && /FORM\s*[-–]?\s*I\b/i.test(xml)) ||
    /Consent for Oocyte Retrieval \/ Embryo Transfer/i.test(xml);
  if (!isFormI || /\bFORM\s*12\b/i.test(xml)) return xml;

  const wife = (fields.patientName || '').trim();
  const husband = (fields.partnerName || '').trim();
  const normAddr = normalizeAddress(fields.address);
  const doctor = resolveDoctorWithTitle(fields, clinic);
  const doctorNoTitle = resolveDoctorWithoutTitle(fields, clinic);
  const clinicStr = buildClinicNameAddress(clinic);
  const witness = buildWitnessNameAndAddress(clinic);
  const date = formatConsentDate(fields.consentDate);
  const husbandLine = buildNameAddress(husband, fields.address);

  let out = xml.replace(/<w:p\b[^>]*(?<!\/)>[\s\S]*?<\/w:p>/g, (para) => {
    const plain = paragraphPlainText(para);
    if (!plain) return para;
    let filled = plain;

    if (
      (wife || husband) &&
      ['Name(s) and address (es) of commissioning person(s) :', 'Name(s) and address(es) of commissioning person(s):', 'Name(s):'].some((l) =>
        paragraphIsLabelOnly(filled, l)
      )
    ) {
      let blocks = docPara(docPPr(TNR_12_FONTS, 'left', 0, 40, 240, '<w:ind w:left="251" w:right="387"/>'), docRun(TNR_12_FONTS, 'Name(s) and address(es) of commissioning person(s):', false));
      if (wife) blocks += docPara(docPPr(TNR_12_FONTS, 'left', 0, 40, 240, '<w:ind w:left="251" w:right="387"/>'), docRun(TNR_12_FONTS, `Wife: ${wife}`, true));
      if (husband) blocks += docPara(docPPr(TNR_12_FONTS, 'left', 0, 40, 240, '<w:ind w:left="251" w:right="387"/>'), docRun(TNR_12_FONTS, `Husband: ${husband}`, true));
      if (normAddr) blocks += docPara(docPPr(TNR_12_FONTS, 'left', 0, 120, 240, '<w:ind w:left="251" w:right="387"/>'), docRun(TNR_12_FONTS, `Address: ${normAddr}`, true));
      return blocks;
    }

    if (normAddr && ['Address (es) of commissioning person(s):', 'Address(es) of commissioning person(s):'].some((l) => paragraphIsLabelOnly(filled, l))) {
      filled = `Address (es) of commissioning person(s): ${normAddr}`;
    } else if (clinicStr && ['Name and address of the Clinic:', 'Name and address of the clinic', 'Name and address of the clinic:'].some((l) => paragraphIsLabelOnly(filled, l))) {
      filled = `Name and address of the Clinic: ${clinicStr}`;
    } else if (doctorNoTitle && /full discussion with/i.test(filled) && !filled.toLowerCase().includes(doctorNoTitle.toLowerCase())) {
      filled = filled.replace(/(had a full discussion with|full discussion with)[\s._\u2026-]{2,}/gi, `$1 Dr. ${doctorNoTitle} `);
    } else if (/personally\s+explained\s+to/i.test(filled) && (/[._\u2026]/.test(filled) || /explained\s+to\s+and\s+the\s+details/i.test(filled))) {
      if (wife && husband) {
        filled = filled.replace(/personally\s+explained\s+to[\s._\u2026-]{0,}and[\s._\u2026-]{0,}the\s+details/gi, `personally explained to ${wife} and ${husband} the details`);
      } else if (wife) {
        filled = filled.replace(/personally\s+explained\s+to[\s._\u2026-]{0,}(?:and[\s._\u2026-]{0,})?the\s+details/gi, `personally explained to ${wife} the details`);
      }
    } else if (witness && ['Name, address and signature of the Witness from the clinic', 'of the Witness from the clinic:'].some((l) => paragraphIsLabelOnly(filled, l))) {
      filled = /of the Witness/i.test(filled) && !/Name, address/i.test(filled) ? `of the Witness from the clinic: ${witness}` : `Name, address and signature of the Witness from the clinic: ${witness}`;
    } else if (husbandLine && /Name, and signature/i.test(filled) && /\(Husband\)/i.test(filled) && !filled.includes(husbandLine)) {
      filled = `Name, and signature: ${husbandLine} (Husband)`;
    } else if (doctor && paragraphIsLabelOnly(filled, 'Name and signature of the Doctor')) {
      filled = `Name and signature of the Doctor: ${doctor}`;
    } else if (paragraphIsLabelOnly(filled, 'Dated') || paragraphIsLabelOnly(filled, 'Dated:')) {
      filled = `Dated: ${date}`;
    }

    if (filled === plain) return para;
    return rebuildWholeParagraph(para, escapeXml(filled));
  });

  // Replace floating VML <v:rect> checkboxes with an aligned table so boxes never overlap text (smart f7a5a01).
  out = out.replace(
    /<w:p\b[^>]*(?<!\/)>(?:(?!<\/w:p>)[\s\S])*?My[\s\S]*?oocytes[\s\S]*?the\s+sperm\s+of\s+my[\s\S]*?husband[\s\S]*?<\/w:p>(?:\s*<w:p\b[^>]*(?<!\/)>(?:(?!<\/w:p>)(?!<w:t\b)[\s\S])*?<\/w:p>){0,2}\s*<w:p\b[^>]*(?<!\/)>(?:(?!<\/w:p>)[\s\S])*?Anonymous[\s\S]*?donor[\s\S]*?oocyte[\s\S]*?anonymous\s+donor[\s\S]*?sperm[\s\S]*?<\/w:p>/i,
    () => buildFormIGameteCheckboxTable()
  );

  // Remove mid-document section breaks and excess OCR spacer paragraphs on Form I page 2 (smart f7a5a01).
  out = cleanFormISectionAndParagraphGaps(out);
  return out;
}

function applyNormalizedSpacing(para: string, beforeTwips: number, afterTwips: number, lineTwips: number): string {
  const spacingTag = `<w:spacing w:before="${beforeTwips}" w:after="${afterTwips}" w:line="${lineTwips}" w:lineRule="auto"/>`;
  if (/<w:pPr\b[^>]*>/i.test(para)) {
    if (/<w:spacing\b[^>]*\/>/i.test(para)) return para.replace(/<w:spacing\b[^>]*\/>/i, spacingTag);
    return para.replace(/(<w:pPr\b[^>]*>)/i, `$1${spacingTag}`);
  }
  return para.replace(/(<w:p\b[^>]*>)/i, `$1<w:pPr>${spacingTag}</w:pPr>`);
}

function applyFormIPage2Layout(para: string, beforeTwips: number, afterTwips: number): string {
  let out = applyNormalizedSpacing(para, beforeTwips, afterTwips, 240);
  if (/<w:ind\b[^>]*\/>/i.test(out)) {
    out = out.replace(/<w:ind\b[^>]*\/>/i, '<w:ind w:left="251" w:right="387"/>');
  } else {
    out = out.replace(/(<w:pPr\b[^>]*>)/i, '$1<w:ind w:left="251" w:right="387"/>');
  }
  if (/<w:jc\b[^>]*\/>/i.test(out)) {
    out = out.replace(/<w:jc\b[^>]*\/>/i, '<w:jc w:val="left"/>');
  }
  return out;
}

function cleanFormISectionAndParagraphGaps(xml: string): string {
  if (!xml) return xml;
  const cleanedXml = xml.replace(
    /(<w:pPr\b(?:(?!<\/w:pPr>)[\s\S])*?)<w:sectPr\b[\s\S]*?<\/w:sectPr>((?:(?!<\/w:pPr>)[\s\S])*?<\/w:pPr>)/gi,
    '$1$2'
  );
  const paras = [...cleanedXml.matchAll(/<w:p\b[^>]*\/>|<w:p\b[^>]*(?<!\/)>[\s\S]*?<\/w:p>/gi)];
  if (!paras.length) return cleanedXml;

  const tableRanges: Array<[number, number]> = [...cleanedXml.matchAll(/<w:tbl\b[\s\S]*?<\/w:tbl>/gi)].map((t) => [
    t.index || 0,
    (t.index || 0) + t[0].length,
  ]);
  const inTable = (idx: number) => tableRanges.some(([s, e]) => idx >= s && idx < e);
  const getPlain = (idx: number) => (paras[idx][0].endsWith('/>') ? '' : paragraphPlainText(paras[idx][0]).trim());

  let out = '';
  let pos = 0;

  for (let i = 0; i < paras.length; i++) {
    const m = paras[i];
    const mIdx = m.index || 0;
    out += cleanedXml.slice(pos, mIdx);
    pos = mIdx + m[0].length;

    let para = m[0];
    if (inTable(mIdx)) {
      out += para;
      continue;
    }

    const plain = getPlain(i);
    if (!plain && !/<w:drawing|<w:pict/i.test(para)) {
      let prevPlain = '';
      for (let p = i - 1; p >= 0; p--) {
        const pt = getPlain(p);
        if (pt) {
          prevPlain = pt;
          break;
        }
      }
      let nextPlain = '';
      for (let n = i + 1; n < paras.length; n++) {
        const nt = getPlain(n);
        if (nt) {
          nextPlain = nt;
          break;
        }
      }
      const dropGap =
        (/about the above procedures/i.test(prevPlain) && /legal parent\(s\)/i.test(nextPlain)) ||
        (/legal parent\(s\)/i.test(prevPlain) && /suitable opportunity to take part in counselling/i.test(nextPlain)) ||
        (/anesthetic proposed/i.test(prevPlain) && /Endorsement by the ART Clinic/i.test(nextPlain)) ||
        (/Endorsement by the ART Clinic/i.test(prevPlain) && /personally explained to/i.test(nextPlain)) ||
        (/^(Address:|Wife:|Husband:)|commissioning person/i.test(prevPlain) && /Name and address of the Clinic/i.test(nextPlain)) ||
        (/Name and address of the Clinic/i.test(prevPlain) && /I have asked the Clinic/i.test(nextPlain)) ||
        i > paras.length - 34;

      if (dropGap) continue;
    }

    if (paragraphIsLabelOnly(plain, 'Name, and signature')) continue;

    if (/about the above procedures|legal parent\(s\)|suitable opportunity to take part in counselling|anesthetic proposed/i.test(plain)) {
      para = applyNormalizedSpacing(para, 0, 100, 240);
    } else if (/^Endorsement by the ART Clinic$/i.test(plain)) {
      para = applyNormalizedSpacing(para, 140, 80, 240);
    } else if (/personally explained to/i.test(plain)) {
      para = applyFormIPage2Layout(para, 0, 140);
    } else if (
      /^(Signature of Commissioning Person|Signature of the Witness from the Clinic)/i.test(plain) ||
      (/Name, and signature/i.test(plain) && /Husband/i.test(plain))
    ) {
      para = applyFormIPage2Layout(para, 0, 440);
    } else if (/^Name and Signature of the Doctor/i.test(plain)) {
      para = applyFormIPage2Layout(para, 0, 360);
    } else if (/^Consent of Husband \/ Partner/i.test(plain)) {
      para = applyFormIPage2Layout(para, 80, 100);
    } else if (/^As the husband\/partner/i.test(plain)) {
      para = applyFormIPage2Layout(para, 0, 140);
    } else if (/^Name:/i.test(plain)) {
      para = applyFormIPage2Layout(para, 0, 40);
    } else if (/^Address:/i.test(plain) && i > paras.length - 34) {
      para = applyFormIPage2Layout(para, 0, 140);
    } else if (/^Name and address of the clinic/i.test(plain)) {
      para = applyFormIPage2Layout(para, 0, 180);
    } else if (/^Dated:/i.test(plain)) {
      para = applyFormIPage2Layout(para, 0, 0);
    }

    out += para;
  }

  out += cleanedXml.slice(pos);
  return out;
}

function buildFormIGameteCheckboxTable(): string {
  const rPr = `<w:rPr>${TNR_12_FONTS}</w:rPr>`;
  const noBorders =
    '<w:tcBorders><w:top w:val="none" w:sz="0" w:space="0" w:color="auto"/><w:left w:val="none" w:sz="0" w:space="0" w:color="auto"/><w:bottom w:val="none" w:sz="0" w:space="0" w:color="auto"/><w:right w:val="none" w:sz="0" w:space="0" w:color="auto"/></w:tcBorders>';
  const boxBorders =
    '<w:tcBorders><w:top w:val="single" w:sz="8" w:space="0" w:color="000000"/><w:left w:val="single" w:sz="8" w:space="0" w:color="000000"/><w:bottom w:val="single" w:sz="8" w:space="0" w:color="000000"/><w:right w:val="single" w:sz="8" w:space="0" w:color="000000"/></w:tcBorders>';
  const zeroMargins =
    '<w:tcMar><w:top w:w="0" w:type="dxa"/><w:left w:w="0" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tcMar>';
  const labelCell = (w: number, text: string) =>
    `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${noBorders}${zeroMargins}<w:vAlign w:val="center"/></w:tcPr><w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:r>${rPr}<w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r></w:p></w:tc>`;
  const boxOrBlank = (w: number, bordered: boolean) =>
    `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${bordered ? boxBorders : noBorders}${zeroMargins}<w:vAlign w:val="center"/></w:tcPr><w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:p></w:tc>`;

  return (
    '<w:tbl><w:tblPr><w:tblW w:w="7780" w:type="dxa"/><w:tblInd w:w="540" w:type="dxa"/>' +
    '<w:tblBorders><w:top w:val="none" w:sz="0" w:space="0" w:color="auto"/><w:left w:val="none" w:sz="0" w:space="0" w:color="auto"/><w:bottom w:val="none" w:sz="0" w:space="0" w:color="auto"/><w:right w:val="none" w:sz="0" w:space="0" w:color="auto"/><w:insideH w:val="none" w:sz="0" w:space="0" w:color="auto"/><w:insideV w:val="none" w:sz="0" w:space="0" w:color="auto"/></w:tblBorders>' +
    '<w:tblLayout w:type="fixed"/></w:tblPr>' +
    '<w:tblGrid><w:gridCol w:w="3100"/><w:gridCol w:w="440"/><w:gridCol w:w="700"/><w:gridCol w:w="3100"/><w:gridCol w:w="440"/></w:tblGrid>' +
    `<w:tr><w:trPr><w:trHeight w:val="440" w:hRule="exact"/></w:trPr>${labelCell(3100, 'My oocytes')}${boxOrBlank(440, true)}${boxOrBlank(700, false)}${labelCell(3100, 'the sperm of my husband')}${boxOrBlank(440, true)}</w:tr>` +
    `<w:tr><w:trPr><w:trHeight w:val="180" w:hRule="exact"/></w:trPr>${boxOrBlank(3100, false)}${boxOrBlank(440, false)}${boxOrBlank(700, false)}${boxOrBlank(3100, false)}${boxOrBlank(440, false)}</w:tr>` +
    `<w:tr><w:trPr><w:trHeight w:val="440" w:hRule="exact"/></w:trPr>${labelCell(3100, 'Anonymous donor oocyte')}${boxOrBlank(440, true)}${boxOrBlank(700, false)}${labelCell(3100, 'anonymous donor sperm')}${boxOrBlank(440, true)}</w:tr>` +
    '</w:tbl>'
  );
}

export function applyFormDFills(xml: string, fields: ConsentFillFields, clinic: ConsentClinicProfile): string {
  const isFormD =
    /\bFORM\s*D\b/i.test(xml) && /GENETIC COUNSELLING CENTRE/i.test(xml);
  if (!isFormD) return xml;

  const clinicStr = buildClinicNameAddress(clinic);
  const regNo = (clinic.pcpndtRegNo || clinic.artRegNo || '').trim();
  const addressTel = [normalizeAddress(fields.address), fields.mobile ? `Tel: ${fields.mobile}` : ''].filter(Boolean).join(', ');
  const referredBy = [fields.referredBy || clinic.consultant1, clinic.consultantReg, clinic.consultantAddress].filter(Boolean).join(', ');
  const date = formatConsentDate(fields.consentDate);
  const docSign = [resolveDoctorWithTitle(fields, clinic), clinic.consultantReg].filter(Boolean).join(', ');

  const fieldRules: Array<[string[], string]> = [
    [['1. Name and address of Genetic Counselling centre.', 'Name and address of Genetic Counselling centre.'], clinicStr],
    [['2. Registration No.', '2. Registration No'], regNo],
    [["3. Patient's name", "Patient's name", '3. Patient’s name', 'Patient’s name'], (fields.patientName || '').trim()],
    [['4. Age'], normalizeAgeYears(fields.age) || (fields.age || '').trim()],
    [["5. Husband's/Father's name", "Husband's/Father's name", '5. Husband’s/Father’s name'], (fields.partnerName || '').trim()],
    [['6. Full address with Tel. No., If any.', 'Full address with Tel. No., If any.'], addressTel],
    [['15. Name and address of', 'Genetic Clinic* to which patient is referred.'], clinicStr],
    [['16. Dates of commencement and completion of genetic counseling.'], date ? `Commencement: ${date}` : ''],
  ];

  // Fill same paragraph or next empty paragraph
  const paras = [...xml.matchAll(/<w:p\b[^>]*(?<!\/)>[\s\S]*?<\/w:p>|<w:p\b[^>]*\/>/g)];
  if (paras.length === 0) return xml;

  const replacements = new Map<number, string>();
  const getPlain = (idx: number) => (paras[idx][0].endsWith('/>') ? '' : paragraphPlainText(paras[idx][0]));

  for (let i = 0; i < paras.length; i++) {
    const plain = getPlain(i);
    if (!plain) continue;
    const matchRule = fieldRules.find(([labels]) => labels.some((l) => plain.toLowerCase().includes(l.toLowerCase())));
    if (matchRule && matchRule[1]) {
      const val = matchRule[1];
      if (i + 1 < paras.length && !getPlain(i + 1)) {
        replacements.set(i + 1, docPara(docPPr(TNR_12_FONTS, 'left', 0, 120, 280), docRun(TNR_12_FONTS, val, true)));
      } else if (!plain.includes(val)) {
        replacements.set(i, rebuildWholeParagraph(paras[i][0], escapeXml(`${plain.trimEnd()} ${val}`)));
      }
      continue;
    }
    if (/7\.\s*Referred by/i.test(plain) && referredBy && !plain.includes(referredBy)) {
      replacements.set(i, rebuildWholeParagraph(paras[i][0], escapeXml(`${plain.trimEnd()} ${referredBy}`)));
    } else if (/administering Genetic Counselling/i.test(plain) && docSign && !plain.includes(docSign)) {
      replacements.set(i, rebuildWholeParagraph(paras[i][0], escapeXml(`${plain.trimEnd()} ${docSign}`)));
    }
  }

  let out = '';
  let pos = 0;
  for (let i = 0; i < paras.length; i++) {
    const m = paras[i];
    out += xml.slice(pos, m.index);
    out += replacements.get(i) ?? m[0];
    pos = (m.index || 0) + m[0].length;
  }
  out += xml.slice(pos);
  return out;
}

export function applyIndoorConsentFormFills(xml: string, fields: ConsentFillFields, clinic: ConsentClinicProfile): string {
  const plainDoc = normalizePlainText(xml);
  if (!/INDOOR NO \/ smART NO/i.test(plainDoc) || !/Spinal \/General \/ Local Anaesthesia/i.test(plainDoc)) {
    return xml;
  }

  const indoor = buildIndoorSmartUhidLine(fields);
  const name = (fields.patientName || '').trim();
  const addr = normalizeAddress(fields.address);
  const proc = (fields.diagnosis || '').trim();
  const rel = (fields.partnerName || '').trim();
  const docNoTitle = resolveDoctorWithoutTitle(fields, clinic);
  const date = formatConsentDate(fields.consentDate);

  return xml.replace(/<w:p\b[^>]*(?<!\/)>[\s\S]*?<\/w:p>/g, (para) => {
    const plain = paragraphPlainText(para);
    if (!plain) return para;
    let filled = plain;

    if (indoor && /INDOOR NO \/ smART NO/i.test(filled) && (filled.includes('_') || paragraphIsLabelOnly(filled, 'INDOOR NO / smART NO:'))) {
      filled = filled.replace(/INDOOR NO \/ smART NO:\s*_{0,}/gi, `INDOOR NO / smART NO: ${indoor}`);
    }
    if (name && /^I_{4,}/i.test(filled)) {
      filled = filled.replace(/^I_{4,}/i, `I, ${name}`);
    }
    if (addr && /Residing at/i.test(filled) && filled.includes('_')) {
      filled = filled.replace(/Residing at_{3,}/gi, `Residing at ${addr}`);
    }
    if (proc && /^\s*procedure_{3,}/i.test(filled)) {
      filled = filled.replace(/^(\s*)procedure_{3,}/i, `$1procedure ${proc}`);
    }
    if (rel && /Whose full name is/i.test(filled) && filled.includes('_')) {
      filled = filled.replace(/Whose full name is_{3,}/gi, `Whose full name is ${rel}`);
    }
    if (docNoTitle && /explained to me by Dr\./i.test(filled) && filled.includes('_')) {
      filled = filled.replace(/explained to me by Dr\._{3,}/gi, `explained to me by Dr. ${docNoTitle}`);
    }
    if (docNoTitle && /any anaesthesia by Dr\./i.test(filled) && filled.includes('_')) {
      filled = filled.replace(/any anaesthesia by Dr\._{3,}/gi, `any anaesthesia by Dr. ${docNoTitle} `);
    }
    if ((/^Date:-$/i.test(filled) || paragraphIsLabelOnly(filled, 'Date:-')) && !/Date:-\s*\d{1,2}[/-]/i.test(filled)) {
      filled = `Date:- ${date}`;
    }

    if (filled === plain) return para;
    return rebuildWholeParagraph(para, escapeXml(filled));
  });
}

export function applyPreparationSheetFills(xml: string, fields: ConsentFillFields): string {
  if (!/PREPARATION AT THE TIME OF IVF BATCH/i.test(xml)) return xml;
  const name = (fields.patientName || '').trim();
  const addr = normalizeAddress(fields.address);
  const tel = (fields.mobile || '').trim();
  const reg = (fields.registrationNo || fields.uhid || '').trim();

  return xml.replace(/<w:p\b[^>]*(?<!\/)>[\s\S]*?<\/w:p>/g, (para) => {
    const plain = paragraphPlainText(para);
    if (!plain) return para;
    if (paragraphIsLabelOnly(plain, 'DATE:') || paragraphIsLabelOnly(plain, 'Date:') || paragraphIsLabelOnly(plain, 'Batch')) {
      return para;
    }
    let filled = plain;
    if (name && paragraphIsLabelOnly(filled, 'Patient Name:')) filled = `Patient Name: ${name}`;
    else if (addr && paragraphIsLabelOnly(filled, 'Address:')) filled = `Address: ${addr}`;
    else if (tel && ['Tel No:', 'Tel No.:', 'Tel. No:'].some((l) => paragraphIsLabelOnly(filled, l))) filled = `Tel No: ${tel}`;
    else if (reg && ['Reg No:', 'Reg No.:', 'Reg. No:'].some((l) => paragraphIsLabelOnly(filled, l))) filled = `Reg No: ${reg}`;

    if (filled === plain) return para;
    return rebuildWholeParagraph(para, escapeXml(filled));
  });
}
