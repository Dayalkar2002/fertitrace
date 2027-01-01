import path from 'path';
import type { ConsentCycleData, EmbryoThawData, EtNoteData, FollicleMonitoringData, MonitoringChartData, OocyteFreezingData, OocyteThawData, ScheduleSheetData, ArtLabReportData } from './cycle-data';
import {
  type ConsentFillFields,
  escapeXml,
  normalizePlainText,
  rebuildWholeParagraph,
} from './xml-helpers';

/**
 * Populates cycle-specific numeric fields, dates, protocols, media, and clinical/cryo tables
 * in cycle-related Miscellaneous templates when filled database cycle records exist.
 * Mirrors smart App_Code/ConsentMiscCycleFill.cs.
 */

export function resolveHeaderCycleAndCategory(
  fields: ConsentFillFields,
  fileName: string,
  cycleNo: string,
  category: string
): { cycleNo: string; category: string } {
  const d = fields.cycleData;
  if (!d || !fileName) return { cycleNo, category };

  const fn = fileName.toUpperCase();
  let matchedCyc = '';
  let matchedCat = '';

  if (fn.includes('MONITORING CHART') && d.monitoringChart) {
    matchedCyc = d.monitoringChart.cycleId;
    matchedCat = d.monitoringChart.category;
  } else if (fn.includes('FOLLICLE MONITORING') && d.follicleMonitoring) {
    matchedCyc = d.follicleMonitoring.cycleId;
    matchedCat = d.follicleMonitoring.category;
  } else if (fn.includes('ART LAB REPORT') && d.artLabReport) {
    matchedCyc = d.artLabReport.cycleId;
    matchedCat = d.artLabReport.category;
  } else if (fn.includes('EMBRYO TRANSFER NOTE') && d.etNote) {
    matchedCyc = d.etNote.cycleId;
    matchedCat = d.etNote.category;
  } else if (fn.includes('OOCYTE FREEZING') && d.oocyteFreezing) {
    matchedCyc = d.oocyteFreezing.cycleId;
    matchedCat = d.oocyteFreezing.category;
  } else if (fn.includes('1ST THAW') && (fn.includes('OOCYTE') || fn.includes('OOYTE')) && d.oocyteThaw1) {
    matchedCyc = d.oocyteThaw1.thawCycleId;
    matchedCat = d.oocyteThaw1.category;
  } else if (fn.includes('2ND THAW') && (fn.includes('OOCYTE') || fn.includes('OOYTE')) && d.oocyteThaw2) {
    matchedCyc = d.oocyteThaw2.thawCycleId;
    matchedCat = d.oocyteThaw2.category;
  } else if (fn.includes('1ST THAW') && fn.includes('EMBRYO') && d.embryoThaw1) {
    matchedCyc = d.embryoThaw1.thawCycleId;
    matchedCat = d.embryoThaw1.category;
  } else if (fn.includes('2ND THAW') && fn.includes('EMBRYO') && d.embryoThaw2) {
    matchedCyc = d.embryoThaw2.thawCycleId;
    matchedCat = d.embryoThaw2.category;
  }

  return {
    cycleNo: matchedCyc.trim() || cycleNo,
    category: matchedCat.trim() || category,
  };
}

export function applyMiscCycleFill(xml: string, fields: ConsentFillFields, sourcePath: string): string {
  const d: ConsentCycleData | null | undefined = fields.cycleData;
  if (!xml || !d) return xml;

  const fn = sourcePath ? path.basename(sourcePath, path.extname(sourcePath)).toUpperCase() : '';

  if ((fn.includes('MONITORING CHART') || /MONITORING CHART DATE/i.test(xml)) && d.monitoringChart) {
    return applyMonitoringChart(xml, d.monitoringChart);
  }
  if ((fn.includes('FOLLICLE MONITORING') || /FOLLICLE MONITORING SHEET/i.test(xml)) && d.follicleMonitoring) {
    return applyFollicleMonitoring(xml, d.follicleMonitoring);
  }
  if ((fn.includes('ART LAB REPORT') || /ART LAB REPORT/i.test(xml)) && d.artLabReport) {
    return applyArtLabReport(xml, fields, d.artLabReport);
  }
  if ((fn.includes('EMBRYO TRANSFER NOTE') || /Transfer Done By/i.test(xml)) && d.etNote) {
    return applyEtNote(xml, d.etNote);
  }
  if (fn.includes('OOCYTE FREEZING') && d.oocyteFreezing) {
    return applyOocyteFreezing(xml, d.oocyteFreezing);
  }
  if (fn.includes('1ST THAW') && (fn.includes('OOCYTE') || fn.includes('OOYTE')) && d.oocyteThaw1) {
    return applyOocyteThaw(xml, d.oocyteThaw1);
  }
  if (fn.includes('2ND THAW') && (fn.includes('OOCYTE') || fn.includes('OOYTE')) && d.oocyteThaw2) {
    return applyOocyteThaw(xml, d.oocyteThaw2);
  }
  if (fn.includes('1ST THAW') && fn.includes('EMBRYO') && d.embryoThaw1) {
    return applyEmbryoThaw(xml, d.embryoThaw1);
  }
  if (fn.includes('2ND THAW') && fn.includes('EMBRYO') && d.embryoThaw2) {
    return applyEmbryoThaw(xml, d.embryoThaw2);
  }
  if ((fn.includes('SCHEDULE SHEET') || /EXP LMP Date/i.test(xml)) && d.scheduleSheet) {
    return applyScheduleSheet(xml, d.scheduleSheet);
  }
  if ((fn.includes('BLASTOMERE') || /SLIDE NO/i.test(xml)) && d.blastomereEmbryosCount) {
    return updateSingleTableCell(xml, 0, 1, 2, d.blastomereEmbryosCount, 22);
  }
  return xml;
}

function cellKey(row: number, col: number): string {
  return `${row}:${col}`;
}

function putCell(map: Map<string, string>, row: number, col: number, val: string | undefined | null) {
  if (val && val.trim()) map.set(cellKey(row, col), val.trim());
}

function stripTags(xml: string): string {
  return (xml || '').replace(/<[^>]+>/g, '').trim();
}

function replaceSlot(text: string, labelPattern: string, value: string | undefined | null, suffix: string): string {
  if (!value) return text;
  const re = new RegExp(`${labelPattern}\\s*_{2,}`, 'gi');
  return text.replace(re, (m) => {
    const colon = m.indexOf(':');
    const label = colon >= 0 ? m.slice(0, colon + 1) : m.replace(/[\s_]+$/, '');
    return `${label} ${value}${suffix}`;
  });
}

function replaceNthSlot(
  text: string,
  labelPattern: string,
  occurrence: number,
  value: string | undefined | null,
  suffix: string
): string {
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

function replaceParagraphs(xml: string, handler: (para: string, plain: string) => string | null): string {
  return xml.replace(/<w:p\b[^>]*(?<!\/)>[\s\S]*?<\/w:p>/gi, (para) => {
    const plain = normalizePlainText(para);
    if (!plain) return para;
    const replaced = handler(para, plain);
    return replaced ?? para;
  });
}

function shrinkParagraphFontSize(para: string, halfPt: number): string {
  const sz = `<w:sz w:val="${halfPt}"/><w:szCs w:val="${halfPt}"/>`;
  const cleaned = para.replace(/<w:sz(?:Cs)?\s+w:val="\d+"\s*\/>/gi, '');
  if (/<w:rPr\b[^>]*>/i.test(cleaned)) {
    return cleaned.replace(/(<w:rPr\b[^>]*>)/i, `$1${sz}`);
  }
  return cleaned.replace(/<w:r>/gi, `<w:r><w:rPr>${sz}</w:rPr>`);
}

function writeCellText(cellXml: string, value: string, halfPtSize: number): string {
  const rPr =
    halfPtSize > 0
      ? `<w:rPr><w:sz w:val="${halfPtSize}"/><w:szCs w:val="${halfPtSize}"/></w:rPr>`
      : '';
  const replacementRun = `<w:r>${rPr}<w:t xml:space="preserve">${escapeXml(value)}</w:t></w:r>`;

  let replacedFirst = false;
  return cellXml.replace(/<w:p\b[^>]*\/>|<w:p\b[^>]*(?<!\/)>[\s\S]*?<\/w:p>/gi, (pm) => {
    if (replacedFirst) return pm;
    replacedFirst = true;
    if (pm.endsWith('/>')) return `<w:p>${replacementRun}</w:p>`;
    const pOpen = (pm.match(/^<w:p\b[^>]*>/) || ['<w:p>'])[0];
    const pPr = (pm.match(/<w:pPr\b[^>]*>[\s\S]*?<\/w:pPr>/) || [''])[0];
    return `${pOpen}${pPr}${replacementRun}</w:p>`;
  });
}

function updateTableCells(
  xml: string,
  tableIndex: number,
  updates: Map<string, string>,
  halfPtSize: number
): string {
  if (!updates.size) return xml;
  const tbls = [...xml.matchAll(/<w:tbl\b[\s\S]*?<\/w:tbl>/gi)];
  if (tableIndex < 0 || tableIndex >= tbls.length) return xml;

  const tblMatch = tbls[tableIndex];
  const tblStr = tblMatch[0];
  const rows = [...tblStr.matchAll(/<w:tr\b[\s\S]*?<\/w:tr>/gi)];
  let tblOut = '';
  let tblPos = 0;

  for (let ri = 0; ri < rows.length; ri++) {
    const rowM = rows[ri];
    const rowIdx = rowM.index || 0;
    tblOut += tblStr.slice(tblPos, rowIdx);
    tblPos = rowIdx + rowM[0].length;

    const cells = [...rowM[0].matchAll(/<w:tc\b[\s\S]*?<\/w:tc>/gi)];
    let rowOut = '';
    let rowPos = 0;
    for (let ci = 0; ci < cells.length; ci++) {
      const cellM = cells[ci];
      const cellIdx = cellM.index || 0;
      rowOut += rowM[0].slice(rowPos, cellIdx);
      rowPos = cellIdx + cellM[0].length;

      const val = updates.get(cellKey(ri, ci));
      rowOut += val ? writeCellText(cellM[0], val, halfPtSize) : cellM[0];
    }
    rowOut += rowM[0].slice(rowPos);
    tblOut += rowOut;
  }
  tblOut += tblStr.slice(tblPos);

  const tblStart = tblMatch.index || 0;
  return xml.slice(0, tblStart) + tblOut + xml.slice(tblStart + tblStr.length);
}

function updateSingleTableCell(
  xml: string,
  tableIndex: number,
  rowIndex: number,
  colIndex: number,
  value: string,
  halfPtSize: number
): string {
  if (!value || !value.trim()) return xml;
  const u = new Map<string, string>();
  u.set(cellKey(rowIndex, colIndex), value);
  return updateTableCells(xml, tableIndex, u, halfPtSize);
}

function applyMonitoringChart(xml: string, m: MonitoringChartData): string {
  let out = replaceParagraphs(xml, (para, plain) => {
    let s = plain;
    if (/Height:/i.test(s)) {
      s = replaceSlot(s, 'Height:', m.height, ' ');
      s = replaceSlot(s, 'Weight:', m.weight, ' ');
      s = replaceSlot(s, 'BMI:', m.bmi, ' ');
      s = replaceSlot(s, 'Allergies:', m.allergies, '');
    }
    if (/^Med\/Surg:/i.test(s) && m.medSurg) s = `Med/Surg: ${m.medSurg}`;

    if (/Previous Attempts/i.test(s)) {
      s = replaceSlot(s, 'Previous Attempts in Craft Clinic:', m.attemptsClinic, ' ');
      s = replaceSlot(s, 'Attempts Elsewhere:', m.attemptsElsewhere, ' ');
    }
    if (/INFERTILITY STATUS:/i.test(s)) {
      s = replaceSlot(s, '\\bG\\b', m.g, ' ');
      s = replaceSlot(s, '\\bP\\b', m.p, ' ');
      s = replaceSlot(s, '\\bAb\\b', m.ab, ' ');
      s = replaceSlot(s, '\\bEct\\b', m.ect, ' ');
      s = replaceSlot(s, 'Duration:', m.duration, ' yrs. ');
      s = replaceSlot(s, 'LMP:', m.lmp, '');
    }
    if (/DIAGNOSIS:/i.test(s) && m.diagnosis) {
      s = replaceSlot(s, 'DIAGNOSIS:', m.diagnosis, '    ');
    }

    let isSemenPara = false;
    if (/Appearance:/i.test(s)) {
      isSemenPara = true;
      s = replaceSlot(s, 'Appearance:', m.semenAppearance, ' ');
      s = replaceSlot(s, 'Volume:', m.semenVolume, '');
    }
    if (/Normomorphs:/i.test(s)) {
      isSemenPara = true;
      s = replaceSlot(s, 'Viscosity:', m.semenViscosity, ' ');
      s = replaceSlot(s, 'Ph:', m.semenPh, '');
    }
    if (/Liquefaction Time:/i.test(s)) {
      isSemenPara = true;
      s = replaceSlot(s, 'Liquefaction Time:', m.semenLiqTime, ' ');
      s = replaceSlot(s, 'Fructose:', m.semenFructose, '');
    }
    if (/Total Count:/i.test(s)) {
      isSemenPara = true;
      s = replaceSlot(s, 'Total Count:', m.semenTotalCount, '');
      s = replaceSlot(s, 'TM:', m.semenTm, ' ');
      s = replaceSlot(s, 'PM:', m.semenPm, '');
    }
    if (/Linearity:/i.test(s)) {
      isSemenPara = true;
      s = replaceSlot(s, 'Linearity:', m.semenLinearity, ' ');
      s = replaceSlot(s, 'Velocity:', m.semenVelocity, '');
    }
    if (/Wbc:/i.test(s)) {
      isSemenPara = true;
      s = replaceSlot(s, 'Wbc:', m.semenWbc, '');
      s = replaceSlot(s, 'Rbc:', m.semenRbc, '');
    }

    const t = s.trim();
    if (/^FSH:$/i.test(t) && m.brandFsh) s = `FSH: ${m.brandFsh}`;
    else if (/^HMG:$/i.test(t) && m.brandHmg) s = `HMG: ${m.brandHmg}`;
    else if (/^Gnrh:$/i.test(t) && m.brandGnrh) s = `Gnrh: ${m.brandGnrh}`;
    else if (/^Antagonist:$/i.test(t) && m.brandAntagonist) s = `Antagonist: ${m.brandAntagonist}`;
    else if (/^HCG:$/i.test(t) && m.brandHcg) s = `HCG: ${m.brandHcg}`;

    if (s === plain) return null;
    const rebuilt = rebuildWholeParagraph(para, escapeXml(s));
    return isSemenPara ? shrinkParagraphFontSize(rebuilt, 15) : rebuilt;
  });

  if (m.days && m.days.length > 0) {
    const updates = new Map<string, string>();
    for (const entry of m.days) {
      if (entry.day < 1 || entry.day > 15) continue;
      const col = entry.day + 1;
      putCell(updates, 17, col, entry.date);
      putCell(updates, 18, col, entry.fsh);
      putCell(updates, 19, col, entry.hmg);
      putCell(updates, 20, col, entry.antagonist);
      putCell(updates, 21, col, entry.clo);
      putCell(updates, 22, col, entry.estrogen);
      putCell(updates, 23, col, entry.progesterone);
      putCell(updates, 24, col, entry.gnRha);
      putCell(updates, 26, col, entry.e2);
      putCell(updates, 27, col, entry.lh);
      putCell(updates, 28, col, entry.hormoneFsh);
      putCell(updates, 29, col, entry.prolactin);
      putCell(updates, 30, col, entry.p4);
      putCell(updates, 31, col, entry.hcg);
      putCell(updates, 32, col, entry.ultrasoundRL);
      putCell(updates, 33, col, entry.endometrium);
    }
    out = updateTableCells(out, 0, updates, 14);
  }

  return fitMonitoringChartToOnePage(out);
}

function fitMonitoringChartToOnePage(xml: string): string {
  // Remove stale manual/cached page break markers before LibreOffice reflows.
  let out = xml.replace(/<w:lastRenderedPageBreak\/>/g, '');

  // Scale table row heights slightly (~82%) so all 34 rows + signature line fit on one landscape page.
  out = out.replace(/<w:trHeight\b([^>]*?)\bw:val="(\d+)"([^>]*?)\/>/g, (_m, before, valStr, after) => {
    const val = Number(valStr);
    if (!Number.isFinite(val) || val <= 0) return _m;
    const scaled = val >= 500 ? Math.round(val * 0.72) : Math.round(val * 0.84);
    const next = Math.max(120, scaled);
    return `<w:trHeight${before}w:val="${next}"${after}/>`;
  });

  // Tighten top spacing of the trailing "Data Entered By / Data Checked By" line.
  out = out.replace(
    /(<w:p\b(?:(?!<\/w:p>)[\s\S])*?Data Entered[\s\S]*?<\/w:p>)/i,
    (p) =>
      p
        .replace(/<w:spacing\b[^>]*\/>/g, '<w:spacing w:before="80" w:after="0" w:line="220" w:lineRule="auto"/>')
  );

  // Ensure empty header/footer reservations don't push the signature line onto a blank page 2.
  out = out.replace(
    /<w:pgMar\b([^>]*?)\/>/,
    (m) =>
      m
        .replace(/\bw:top="\d+"/, 'w:top="180"')
        .replace(/\bw:bottom="\d+"/, 'w:bottom="180"')
        .replace(/\bw:header="\d+"/, 'w:header="180"')
        .replace(/\bw:footer="\d+"/, 'w:footer="180"')
  );

  return out;
}

function applyFollicleMonitoring(xml: string, fm: FollicleMonitoringData): string {
  if (!fm.visits || fm.visits.length === 0) return xml;

  let visitIdx = 0;
  const out = replaceParagraphs(xml, (para, plain) => {
    if (/Day of stimulation:/i.test(plain) && visitIdx < fm.visits.length) {
      const v = fm.visits[visitIdx++];
      let s = plain;
      s = replaceSlot(s, 'Date:', v.date, ' ');
      s = replaceSlot(s, 'Day of stimulation:', v.dayOfStim, '');
      return rebuildWholeParagraph(para, escapeXml(s));
    }
    return null;
  });

  const tbls = [...out.matchAll(/<w:tbl\b[\s\S]*?<\/w:tbl>/gi)];
  if (!tbls.length) return out;

  const rows = [...tbls[0][0].matchAll(/<w:tr\b[\s\S]*?<\/w:tr>/gi)];
  const updates = new Map<string, string>();
  let blockOffset = 0;

  for (let ri = 0; ri < rows.length; ri++) {
    const rowText = stripTags(rows[ri][0]);
    if (!/TOTAL FOLLICLES/i.test(rowText)) continue;

    const tcs = [...rows[ri][0].matchAll(/<w:tc\b[\s\S]*?<\/w:tc>/gi)];
    let slot = 0;
    for (let ci = 0; ci < tcs.length; ci++) {
      const ct = stripTags(tcs[ci][0]);
      if (/TOTAL FOLLICLES|RIGHT OVARY|LEFT OVARY|ENDO/i.test(ct)) {
        const vIdx = blockOffset + slot;
        if (vIdx < fm.visits.length) {
          const v = fm.visits[vIdx];
          let val = ct;
          if (/TOTAL FOLLICLES/i.test(ct) && v.totalFollicles) val = `TOTAL FOLLICLES: ${v.totalFollicles}`;
          else if (/RIGHT OVARY/i.test(ct) && v.rightOvary) val = `RIGHT OVARY: ${v.rightOvary}`;
          else if (/LEFT OVARY/i.test(ct) && v.leftOvary) val = `LEFT OVARY: ${v.leftOvary}`;
          else if (/ENDO/i.test(ct) && v.endo) val = `ENDO: ${v.endo}`;
          if (val !== ct) updates.set(cellKey(ri, ci), val);
        }
        if (/ENDO/i.test(ct)) slot += 1;
      }
    }

    if (/TOTAL FOLLICLES/i.test(rowText) && ri + 3 < rows.length && !/ENDO/i.test(rowText)) {
      continue;
    }
    if (/ENDO/i.test(rowText)) blockOffset += 3;
  }

  return updateTableCells(out, 0, updates, 14);
}

function applyArtLabReport(xml: string, fields: ConsentFillFields, a: ArtLabReportData): string {
  const out = replaceParagraphs(xml, (para, plain) => {
    let s = plain;
    if (/Date of Retrieval:/i.test(s)) s = replaceSlot(s, 'Date of Retrieval:', a.retrievalDate, '.');
    if (/Oocytes Retrieved from Self:/i.test(s)) s = replaceSlot(s, 'Oocytes Retrieved from Self:', a.oocytesRetrievedSelf, '');
    if (/TOTAL OOCYTES ALLOTED:/i.test(s)) s = replaceSlot(s, 'TOTAL OOCYTES ALLOTED:', a.totalOocytesAllotted, '  ');
    if (/D3:\s*DATE:/i.test(s)) {
      s = replaceSlot(s, 'D3:\\s*DATE:', a.d3Date, ' ');
      s = replaceSlot(s, 'D5\\s*:\\s*DATE\\s*:', a.d5Date, ' ');
    }
    if (/Summary:\s*D3:/i.test(s)) {
      s = replaceNthSlot(s, '(?:Transferred:|Transfered:)', 1, a.d3Transferred, ' ');
      s = replaceNthSlot(s, 'Freeze:', 1, a.d3Freeze, '.');
      s = replaceNthSlot(s, 'Stuck:', 1, a.d3Stuck, '.');
      s = replaceSlot(s, 'Kept for Blast:', a.d3KeptForBlast, '.');
      s = replaceNthSlot(s, 'Discard:', 1, a.d3Discard, '.');
      s = replaceNthSlot(s, 'Donated:', 1, a.d3Donated, ' ');
      s = replaceNthSlot(s, '(?:Transferred:|Transfered:)', 1, a.d5Transferred, '.');
      s = replaceNthSlot(s, 'Freeze:', 1, a.d5Freeze, '.');
      s = replaceNthSlot(s, 'Stuck:', 1, a.d5Stuck, '.');
      s = replaceNthSlot(s, 'Discard:', 1, a.d5Discard, '.');
      s = replaceNthSlot(s, 'Donated:', 1, a.d5Donated, ' ');
    }
    if (/^Donated for Research:/i.test(s)) {
      s = replaceSlot(s, 'Donated for Research:', a.d3DonatedResearch, '.');
    }
    return s === plain ? null : rebuildWholeParagraph(para, escapeXml(s));
  });

  const u = new Map<string, string>();
  putCell(u, 11, 2, a.ivfMiiTotal); putCell(u, 11, 3, a.ivfMiiDeg); putCell(u, 11, 4, a.ivfMii0Pb);
  putCell(u, 11, 5, a.ivfMii0Pn); putCell(u, 11, 6, a.ivfMii1Pn); putCell(u, 11, 7, a.ivfMii2Pn);
  putCell(u, 11, 8, a.ivfMii3Pn); putCell(u, 11, 9, a.ivfMiiCleaved);

  putCell(u, 12, 2, a.ivfMiTotal); putCell(u, 12, 3, a.ivfMiDeg); putCell(u, 12, 4, a.ivfMi0Pb);
  putCell(u, 12, 5, a.ivfMi0Pn); putCell(u, 12, 6, a.ivfMi1Pn); putCell(u, 12, 7, a.ivfMi2Pn);
  putCell(u, 12, 8, a.ivfMi3Pn); putCell(u, 12, 9, a.ivfMiCleaved);

  putCell(u, 13, 2, a.ivfGvTotal); putCell(u, 13, 3, a.ivfGvDeg); putCell(u, 13, 4, a.ivfGv0Pb);
  putCell(u, 13, 5, a.ivfGv0Pn); putCell(u, 13, 6, a.ivfGv1Pn); putCell(u, 13, 7, a.ivfGv2Pn);
  putCell(u, 13, 8, a.ivfGv3Pn); putCell(u, 13, 9, a.ivfGvCleaved);
  putCell(u, 14, 3, a.ivfDegCount);

  putCell(u, 11, 18, a.icsiMiiTotal); putCell(u, 11, 19, a.icsiMiiDeg); putCell(u, 11, 20, a.icsiMii0Pb);
  putCell(u, 11, 21, a.icsiMii0Pn); putCell(u, 11, 22, a.icsiMii1Pn); putCell(u, 11, 23, a.icsiMii2Pn);
  putCell(u, 11, 24, a.icsiMii3Pn); putCell(u, 11, 25, a.icsiMiiCleaved);

  putCell(u, 12, 18, a.icsiMiTotal); putCell(u, 12, 19, a.icsiMiDeg); putCell(u, 12, 20, a.icsiMi0Pb);
  putCell(u, 12, 21, a.icsiMi0Pn); putCell(u, 12, 22, a.icsiMi1Pn); putCell(u, 12, 23, a.icsiMi2Pn);
  putCell(u, 12, 24, a.icsiMi3Pn); putCell(u, 12, 25, a.icsiMiCleaved);

  putCell(u, 13, 18, a.icsiGvTotal); putCell(u, 13, 19, a.icsiGvDeg); putCell(u, 13, 20, a.icsiGv0Pb);
  putCell(u, 13, 21, a.icsiGv0Pn); putCell(u, 13, 22, a.icsiGv1Pn); putCell(u, 13, 23, a.icsiGv2Pn);
  putCell(u, 13, 24, a.icsiGv3Pn); putCell(u, 13, 25, a.icsiGvCleaved);
  putCell(u, 14, 19, a.icsiDegCount);

  putCell(u, 18, 0, a.ivfEmbryos);
  putCell(u, 18, 1, a.icsiEmbryos);
  putCell(u, 18, 2, a.totalEmbryos);
  putCell(u, 18, 3, a.mediaBrand);
  putCell(u, 18, 4, a.mediaSeries);
  putCell(u, 18, 5, a.incubatorUsed);
  putCell(u, 18, 7, a.gas);

  for (let i = 0; i < a.d3Rows.length && i < 17; i++) {
    const r = 21 + i;
    const er = a.d3Rows[i];
    putCell(u, r, 1, er.source);
    putCell(u, r, 2, er.col1);
    putCell(u, r, 3, er.col2);
    putCell(u, r, 4, er.col3);
    putCell(u, r, 5, er.col4);
    putCell(u, r, 6, er.col5);
  }
  for (let i = 0; i < a.d5Rows.length && i < 17; i++) {
    const r = 21 + i;
    const br = a.d5Rows[i];
    putCell(u, r, 7, br.col1);
    putCell(u, r, 8, br.col2);
    putCell(u, r, 9, br.col3);
    putCell(u, r, 10, br.col4);
    putCell(u, r, 11, br.col5);
    putCell(u, r, 12, br.col6);
  }

  putCell(u, 42, 0, a.semenFreezeId);
  putCell(u, 42, 1, a.semenFreezeId || a.semenVol ? fields.uhid : '');
  putCell(u, 42, 4, a.semenVol);
  putCell(u, 42, 5, a.semenCount);
  putCell(u, 42, 6, a.semenTm);
  putCell(u, 42, 7, a.semenPm);
  putCell(u, 42, 10, a.semenThawDate);
  putCell(u, 42, 12, a.semenCycleId);

  return updateTableCells(out, 0, u, 12);
}

function applyEtNote(xml: string, et: EtNoteData): string {
  let out = replaceParagraphs(xml, (para, plain) => {
    let s = plain;
    if (/Transfer Done By:/i.test(s)) {
      if (et.transferDate) s = s.replace(/Date:\s*\S+/i, `Date: ${et.transferDate}`);
      if (et.embryologist) s = replaceSlot(s, 'Embryologist:', et.embryologist, '');
      if (et.surgeon) {
        s = s.replace(/Transfer Done By:\s*Dr\.?.*?(?=\s+Embryologist:|$)/i, `Transfer Done By: ${et.surgeon}`);
      }
    }
    if (/Anaesthesia:/i.test(s)) {
      s = replaceSlot(s, 'Anaesthesia:\\s*None/Other', et.anaesthesia, ' ');
      s = replaceSlot(s, 'Complications:\\s*None/Yes:', et.complications, '');
    }
    if (/FINDINGS:/i.test(s) && et.bimanual) {
      s = `FINDINGS: Bimanual Examination: ${et.bimanual}${et.uterusPosition ? ` (${et.uterusPosition})` : ''}  Tenaculum Required: ${et.tenaculum}`;
    }
    if (/Mock Transfer Done:/i.test(s) && et.mockTransfer) {
      s = `Mock Transfer Done: ${et.mockTransfer}  Dilator Required: ${et.dilator}  Ultrasound Guidance: ${et.ultrasound}`;
    }
    if (/Catheter Used \(Initial Attempt\):/i.test(s) && (et.catheter || et.difficulty)) {
      s = `Catheter Used (Initial Attempt): ${et.catheter || 'CCD/LABOTECT/COOK'}    Difficulty: ${et.difficulty || 'None/Some/Moderate/Significant'}`;
    }
    if (/Depth of Placement:/i.test(s)) {
      s = replaceSlot(s, 'Depth of Placement:', et.depthCms, ' ');
      if (et.bloodOnCatheter) s = s.replace(/Blood on Catheter:.*$/i, `Blood on Catheter: ${et.bloodOnCatheter}`);
    }
    if (/Embryos Remaining in a Catheter/i.test(s) && et.embryoRemaining) {
      s = `Embryos Remaining in a Catheter after Transfer: ${et.embryoRemaining}`;
    }
    if (/No\. of Embryos Transferred:/i.test(s)) {
      s = replaceSlot(s, 'No\\. of Embryos Transferred:', et.transferredCount, '  ');
      s = replaceSlot(s, 'No\\. of Embryos Frozen:', et.frozenCount, '');
    }
    if (/^Comments:/i.test(s) && et.comments) s = `Comments: ${et.comments}`;
    return s === plain ? null : rebuildWholeParagraph(para, escapeXml(s));
  });

  if (et.d3Rows && et.d3Rows.length > 0) {
    const u0 = new Map<string, string>();
    for (let i = 0; i < et.d3Rows.length && i < 6; i++) {
      const r = et.d3Rows[i];
      putCell(u0, 1 + i, 0, String(i + 1));
      putCell(u0, 1 + i, 1, r.source);
      putCell(u0, 1 + i, 2, r.col1);
      putCell(u0, 1 + i, 3, r.col2);
      putCell(u0, 1 + i, 4, r.col3);
      putCell(u0, 1 + i, 5, r.col4);
    }
    out = updateTableCells(out, 0, u0, 16);
  }
  if (et.d5Rows && et.d5Rows.length > 0) {
    const u1 = new Map<string, string>();
    for (let i = 0; i < et.d5Rows.length && i < 6; i++) {
      const r = et.d5Rows[i];
      putCell(u1, 1 + i, 0, String(i + 1));
      putCell(u1, 1 + i, 1, r.source);
      putCell(u1, 1 + i, 2, r.col1);
      putCell(u1, 1 + i, 3, r.col2);
      putCell(u1, 1 + i, 4, r.col3);
      putCell(u1, 1 + i, 5, r.col4);
      putCell(u1, 1 + i, 6, r.col5);
    }
    out = updateTableCells(out, 1, u1, 16);
  }
  return out;
}

function applyOocyteFreezing(xml: string, ofz: OocyteFreezingData): string {
  let out = replaceParagraphs(xml, (para, plain) => {
    let s = plain;
    if (/Freeze Date:/i.test(s)) {
      s = replaceSlot(s, 'Freeze Date:', ofz.freezeDate, ' ');
      s = replaceSlot(s, 'Media:', ofz.media, ' ');
      s = replaceSlot(s, 'Protocol:', ofz.protocol, ' ');
      s = replaceSlot(s, 'Done By:', ofz.doneBy, '');
    }
    return s === plain ? null : rebuildWholeParagraph(para, escapeXml(s));
  });

  if (ofz.rows && ofz.rows.length > 0) {
    const u = new Map<string, string>();
    for (let i = 0; i < ofz.rows.length && i < 25; i++) {
      const row = ofz.rows[i];
      putCell(u, 1 + i, 1, row.location);
      putCell(u, 1 + i, 2, row.cellStage);
      putCell(u, 1 + i, 3, row.cellGrade);
      putCell(u, 1 + i, 4, row.remarks);
    }
    out = updateTableCells(out, 0, u, 16);
  }
  return out;
}

function applyOocyteThaw(xml: string, ot: OocyteThawData): string {
  let out = replaceParagraphs(xml, (para, plain) => {
    let s = plain;
    if (/Freeze Date:/i.test(s)) s = replaceSlot(s, 'Freeze Date:', ot.freezeDate, '');
    if (/^Date:/i.test(s) && /Protocol:/i.test(s)) {
      s = replaceSlot(s, 'Date:', ot.thawDate, ' ');
      s = replaceSlot(s, 'Media:', ot.media, ' ');
      s = replaceSlot(s, 'Protocol:', ot.protocol, ' ');
      s = replaceSlot(s, 'Done By:', ot.doneBy, '');
    }
    if (/Total Ooctytes Thawed:/i.test(s)) {
      s = replaceSlot(s, 'Total Ooctytes Thawed:', String(ot.totalThawed), ' ');
      s = replaceSlot(s, 'Oocytes Survived:', String(ot.survived), ' ');
      s = replaceSlot(s, 'Oocytes Not Survived:', String(ot.notSurvived), ' ');
      s = replaceSlot(s, 'Oocytes Donated:', String(ot.donated), '');
    }
    if (/Oocytes Used for Self:/i.test(s)) {
      s = replaceSlot(s, 'Oocytes Used for Self:', String(ot.usedForSelf), '  ');
      s = replaceSlot(s, 'Date:', ot.thawDate, ' ');
      s = replaceSlot(s, 'Done By:', ot.doneBy, ' ');
    }
    if (/Oocytes Remaining:/i.test(s)) s = replaceSlot(s, 'Oocytes Remaining:', String(ot.remaining), ' ');
    if (/^Date of Freezing:/i.test(s) && ot.freezeDate) {
      s = replaceSlot(s, 'Date of Freezing:', ot.freezeDate, ' ');
    }
    return s === plain ? null : rebuildWholeParagraph(para, escapeXml(s));
  });

  if (ot.rows && ot.rows.length > 0) {
    const u0 = new Map<string, string>();
    for (let i = 0; i < ot.rows.length && i < 10; i++) {
      const r = ot.rows[i];
      putCell(u0, 1 + i, 1, r.location);
      putCell(u0, 1 + i, 2, r.freezingStageGrade);
      putCell(u0, 1 + i, 3, r.postThaw);
      putCell(u0, 1 + i, 4, r.fate);
      putCell(u0, 1 + i, 5, r.patientId);
      putCell(u0, 1 + i, 6, r.cycleId);
    }
    out = updateTableCells(out, 0, u0, 16);
  }
  if (ot.allotments && ot.allotments.length > 0) {
    const u1 = new Map<string, string>();
    let recRow = 2;
    for (const al of ot.allotments) {
      const targetRow = al.label.toUpperCase() === 'SELF' ? 1 : recRow++;
      if (targetRow > 5) continue;
      putCell(u1, targetRow, 1, String(al.total));
      putCell(u1, targetRow, 2, String(al.mii));
      putCell(u1, targetRow, 3, String(al.mi));
      putCell(u1, targetRow, 4, String(al.gv));
      putCell(u1, targetRow, 5, al.patientId);
      putCell(u1, targetRow, 6, al.cycleId);
    }
    out = updateTableCells(out, 1, u1, 16);
  }
  return out;
}

function applyEmbryoThaw(xml: string, et: EmbryoThawData): string {
  let out = replaceParagraphs(xml, (para, plain) => {
    let s = plain;
    if (/Freeze Date:/i.test(s)) s = replaceSlot(s, 'Freeze Date:', et.freezeDate, '');
    if (/^Date:/i.test(s) && /Protocol:/i.test(s)) {
      s = replaceSlot(s, 'Date:', et.thawDate, ' ');
      s = replaceSlot(s, 'Media:', et.media, ' ');
      s = replaceSlot(s, 'Protocol:', et.protocol, ' ');
      s = replaceSlot(s, 'Done By:', et.doneBy, '');
    }
    if (/Total Embryos Thawed:/i.test(s)) {
      s = replaceSlot(s, 'Total Embryos Thawed:', String(et.totalThawed), ' ');
      s = replaceSlot(s, 'Embryos Survived:', String(et.survived), ' ');
      s = replaceSlot(s, 'Embryos Not Survived:', String(et.notSurvived), ' ');
      s = replaceSlot(s, 'Embryos Donated:', String(et.donated), '');
    }
    if (/Total Embryos Transferred:/i.test(s)) {
      s = replaceSlot(s, 'Total Embryos Transferred:', String(et.transferred), '  ');
      s = replaceSlot(s, 'Date:', et.thawDate, ' ');
      s = replaceSlot(s, 'Done By:', et.doneBy, ' ');
    }
    if (/Embryos Remaining:/i.test(s)) s = replaceSlot(s, 'Embryos Remaining:', String(et.remaining), ' ');
    if (/^Date of Freezing:/i.test(s) && et.freezeDate) {
      s = replaceSlot(s, 'Date of Freezing:', et.freezeDate, ' ');
    }
    return s === plain ? null : rebuildWholeParagraph(para, escapeXml(s));
  });

  if (et.rows && et.rows.length > 0) {
    const u0 = new Map<string, string>();
    for (let i = 0; i < et.rows.length && i < 10; i++) {
      const r = et.rows[i];
      putCell(u0, 1 + i, 1, r.location);
      putCell(u0, 1 + i, 2, r.freezingStageGrade);
      putCell(u0, 1 + i, 3, r.postThaw);
      putCell(u0, 1 + i, 4, r.fate);
      putCell(u0, 1 + i, 5, r.patientId);
      putCell(u0, 1 + i, 6, r.cycleId);
    }
    out = updateTableCells(out, 0, u0, 16);
  }
  return out;
}

function applyScheduleSheet(xml: string, sc: ScheduleSheetData): string {
  const u = new Map<string, string>();
  putCell(u, 1, 2, sc.lmpDate);
  putCell(u, 1, 4, sc.proc);
  putCell(u, 1, 10, sc.stimuStartDate);
  putCell(u, 1, 11, sc.stimuStopDate);
  putCell(u, 1, 12, sc.hcgDateTime);
  putCell(u, 1, 13, sc.opDate);
  putCell(u, 1, 14, sc.etDate);
  putCell(u, 1, 15, sc.bhcgDate);
  return updateTableCells(xml, 0, u, 14);
}
