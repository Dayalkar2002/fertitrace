import fs from 'node:fs';
import path from 'node:path';
import { buildParams, executeDRL, executeText } from '@/lib/db/spExecutor';
import { rowVal } from '@/lib/db/row';
import { isDbConfigured } from '@/lib/db/pool';
import {
  ART_CYCLE_TYPES,
  type ArtCycleOption,
  type ArtCycleSummaryResult,
  type ArtCycleTypeIndex,
  type IuiReportId,
  type IuiSummaryResult,
  type ReportRow,
  type ReportSection,
} from '@/lib/types/reports';

export type {
  ArtCycleOption,
  ArtCycleSummaryResult,
  ArtCycleTypeIndex,
  IuiReportId,
  IuiSummaryResult,
  ReportRow,
  ReportSection,
};

function toRows(result: { recordsets?: unknown[]; recordset?: unknown }): ReportRow[] {
  const set = (result.recordsets?.[0] ?? result.recordset) as ReportRow[] | undefined;
  if (!Array.isArray(set)) return [];
  return set.map((row) => ({ ...row }));
}

async function runSp(procName: string, paramNames: string, values: unknown[]): Promise<ReportRow[]> {
  const result = await executeDRL(procName, buildParams(paramNames, values));
  return toRows(result);
}

async function trySp(procName: string, paramNames: string, values: unknown[]): Promise<ReportRow[]> {
  try {
    return await runSp(procName, paramNames, values);
  } catch {
    return [];
  }
}

async function tryText(sqlQuery: string, params: Array<{ name: string; value: unknown }>): Promise<ReportRow[]> {
  try {
    return toRows(await executeText<ReportRow>(sqlQuery, params));
  } catch {
    return [];
  }
}

function isTrue(value: unknown): boolean {
  if (value === true || value === 1) return true;
  const text = String(value ?? '').trim().toLowerCase();
  return text === 'true' || text === '1' || text === 'yes';
}

function indicationFromLabel(label: string): string {
  for (const sep of ['---', '·']) {
    const idx = label.indexOf(sep);
    if (idx >= 0) return label.slice(idx + sep.length).trim();
  }
  return label.trim();
}

function iuiKindFromIndication(indication: string): 'Single IUI' | 'Double IUI' {
  const double = ['IUI Double Husband', 'Thaw Double Husband', 'Thaw Double Donor'];
  return double.includes(indication) ? 'Double IUI' : 'Single IUI';
}

function joinFlags(row: ReportRow, flags: Array<[string, string]>): string {
  return flags
    .filter(([key]) => isTrue(rowVal(row, key)))
    .map(([, label]) => label)
    .join(', ');
}

function artTitle(type: ArtCycleTypeIndex): string {
  if (type === 1) return 'FET Report';
  if (type === 2) return 'Oocytes Report';
  if (type === 3) return 'THO Report';
  if (type === 4) return 'Embryos Report';
  if (type === 5) return 'OD Report';
  if (type === 6) return 'OR Report';
  return 'OP Report';
}

function clampArtType(value: number): ArtCycleTypeIndex {
  if (value >= 0 && value <= 6) return value as ArtCycleTypeIndex;
  return 0;
}

const IUI_ANALYSIS_CORE = `
SELECT IUIAnalysis.IUIAID, IUIAnalysis.IUIASpermID, IUIAnalysis.IUIADate, IUIAnalysis.IUIVDate, IUIAnalysis.IUIAIndication,
  IUIAnalysis.IUIACollProb, IUIAnalysis.IUIAAbstinence, IUIAnalysis.LabOptID, IUIAnalysis.MtdID,
  IUIAnalysis.IUIAContamination, IUIAnalysis.AppID, IUIAnalysis.ColID, IUIAnalysis.ViscoID,
  IUIAnalysis.IUIANMPH1, IUIAnalysis.IUIANMPH2, IUIAnalysis.LiqID, IUIAnalysis.IUIATimeOfLiq,
  IUIAnalysis.IUIAAgglut, IUIAnalysis.IUIAAntibodies, IUIAnalysis.FrucID, IUIAnalysis.IUIALin,
  IUIAnalysis.IUIAVelocity, IUIAnalysis.IUIApH, IUIAnalysis.IUIABVol, IUIAnalysis.IUIABSperms,
  IUIAnalysis.IUIABMotility, IUIAnalysis.IUIABProgMotility, IUIAnalysis.IUIABGrade1,
  IUIAnalysis.IUIABGrade2, IUIAnalysis.IUIABGrade3, IUIAnalysis.IUIABGrade4, IUIAnalysis.IUIABWBC,
  IUIAnalysis.IUIABRBC, IUIAnalysis.IUIABECell, IUIAnalysis.IUIABRCell, IUIAnalysis.IUIAAVol,
  IUIAnalysis.IUIAASperms, IUIAnalysis.IUIAAMotility, IUIAnalysis.IUIAAProgMotility,
  CommonMaster.CommName AS LabOptName, CommonMaster_1.CommName AS MtdName,
  CommonMaster_2.CommName AS AppName, CommonMaster_3.CommName AS ColName,
  CommonMaster_4.CommName AS LiqName, CommonMaster_5.CommName AS FrucName,
  CommonMaster_6.CommName AS ViscoName, CommonMaster_7.CommName AS SpermName,
  CommonMaster_8.CommName AS IndicationName, CommonMaster_9.CommName AS CollProbName,
  CommonMaster_10.CommName AS LinName, CommonMaster_11.CommName AS LinAName,
  CommonMaster_12.CommName AS IUIAContaminationName, CommonMaster_13.CommName AS IUIIndicationName,
  IUIAnalysis.IUIABRecovery, IUIAnalysis.IUIThawDate, IUIAAS24Hr, IUIAAS12Hr, IUIAFreezingId,
  IUIAnalysis.IUIAAGrade1, IUIAnalysis.IUIAAGrade2, IUIAnalysis.IUIAAGrade3, IUIAnalysis.IUIAAGrade4`;

const IUI_ANALYSIS_HSA_COLS = `,
  IUIAnalysis.IUIAAbnormalForms, IUIAnalysis.IUIAAbnormalHeads, IUIAnalysis.IUIAAbnormalMidpieces,
  IUIAnalysis.IUIAAbnormalTails, IUIAnalysis.IUIAExcessCytoplasm, IUIAnalysis.IUIATZI,
  IUIAnalysis.IUIAImpression, IUIAnalysis.IUIAMicroscopicImage, IUIAnalysis.IUIAMicroscopicImage24,
  IUIAnalysis.IUIAMicroscopicImage48`;

const IUI_ANALYSIS_PREP_COLS = `,
  IUIAnalysis.IUIAMediaUsed, IUIAnalysis.IUIAMediaLotNo, IUIAnalysis.IUIAWashes, IUIAnalysis.IUIACentrifugation,
  IUIAnalysis.IUIARemarks, IUIAnalysis.IUIAFinalSuitable, IUIAnalysis.IUIAFinalDecidedBy`;

const IUI_ANALYSIS_FROM = `
FROM IUIAnalysis
INNER JOIN IUIUterusOvaries ON IUIUterusOvaries.IUIID = IUIAnalysis.IUIID
LEFT JOIN CommonMaster ON IUIAnalysis.LabOptID = CommonMaster.CommID
LEFT JOIN CommonMaster AS CommonMaster_1 ON IUIAnalysis.MtdID = CommonMaster_1.CommID
LEFT JOIN CommonMaster AS CommonMaster_2 ON IUIAnalysis.AppID = CommonMaster_2.CommID
LEFT JOIN CommonMaster AS CommonMaster_3 ON IUIAnalysis.ColID = CommonMaster_3.CommID
LEFT JOIN CommonMaster AS CommonMaster_4 ON IUIAnalysis.LiqID = CommonMaster_4.CommID
LEFT JOIN CommonMaster AS CommonMaster_5 ON IUIAnalysis.FrucID = CommonMaster_5.CommID
LEFT JOIN CommonMaster AS CommonMaster_6 ON IUIAnalysis.ViscoID = CommonMaster_6.CommID
LEFT JOIN CommonMaster AS CommonMaster_7 ON IUIAnalysis.IUIASpermID = CommonMaster_7.CommID
LEFT JOIN CommonMaster AS CommonMaster_8 ON IUIAnalysis.IUIAIndication = CommonMaster_8.CommID
LEFT JOIN CommonMaster AS CommonMaster_9 ON IUIAnalysis.IUIACollProb = CommonMaster_9.CommID
LEFT JOIN CommonMaster AS CommonMaster_10 ON IUIAnalysis.IUIALin = CommonMaster_10.CommID
LEFT JOIN CommonMaster AS CommonMaster_11 ON IUIAnalysis.IUIALinearity = CommonMaster_11.CommID
LEFT JOIN CommonMaster AS CommonMaster_12 ON IUIAnalysis.IUIAContamination = CommonMaster_12.CommID
LEFT JOIN CommonMaster AS CommonMaster_13 ON IUIUterusOvaries.IUIIndication = CommonMaster_13.CommID
WHERE IUIAnalysis.IUIID = @IUIID AND IUIAnalysis.PatID = @PatID AND IUIAnalysis.SatID = @SatID
ORDER BY IUIAnalysis.IUIADate ASC, IUIAnalysis.IUIAID ASC`;

const DEFAULT_MICROSCOPIC_IMAGE = '/images/hsa/default_semen_micrograph.png';

function resolveMicroscopicImageUrl(rawPath: string): string {
  const cleaned = (rawPath || '').trim();
  if (!cleaned) return DEFAULT_MICROSCOPIC_IMAGE;
  if (/^(https?:|data:image\/)/i.test(cleaned)) return cleaned;
  const baseName = path.basename(cleaned.replace(/\\/g, '/'));
  const publicMedia = path.join(process.cwd(), 'public', 'media', baseName);
  if (fs.existsSync(publicMedia)) return `/media/${encodeURIComponent(baseName)}`;
  const publicHsa = path.join(process.cwd(), 'public', 'images', 'hsa', baseName);
  if (fs.existsSync(publicHsa)) return `/images/hsa/${encodeURIComponent(baseName)}`;
  if (cleaned.startsWith('/')) return cleaned;
  return DEFAULT_MICROSCOPIC_IMAGE;
}

export async function listIuiReportIds(patId: number, satId: number): Promise<IuiReportId[]> {
  const rows = await runSp('spIUIUterusOvariesExtDRL', '@PatID,@SatID,@QueryIndex', [patId, satId, 2]);
  return rows
    .map<IuiReportId | null>((row) => {
      const iuiId = rowVal(row, 'IUIID', 'IuiId');
      if (!iuiId || iuiId === '0') return null;
      const rawLabel = rowVal(row, 'IUIIndication', 'Indication') || iuiId;
      const indication = indicationFromLabel(rawLabel) || 'IUI';
      const cleanLabel = indication !== iuiId ? `${iuiId} · ${indication}` : iuiId;
      return { iuiId, label: cleanLabel, indication };
    })
    .filter((row): row is IuiReportId => row !== null);
}

export async function loadIuiSummary(patId: number, satId: number, iuiId: string, label = ''): Promise<IuiSummaryResult> {
  const params = [
    { name: '@PatID', value: patId },
    { name: '@SatID', value: satId },
    { name: '@IUIID', value: iuiId },
  ];

  const uterusResult = await executeText<ReportRow>(
    `SELECT *, CommName AS RefDoctor
     FROM IUIUterusOvaries
     INNER JOIN PatientMaster ON IUIUterusOvaries.PatID = PatientMaster.PatID
     LEFT JOIN CommonMaster ON CommonMaster.CommID = PatientMaster.RefID
       AND IUIUterusOvaries.SatID = PatientMaster.SatId
     LEFT JOIN IUIOutCome ON IUIOutCome.PatID = PatientMaster.PatID
       AND IUIOutCome.IUIID = IUIUterusOvaries.IUIID
     WHERE PatientMaster.PatID = @PatID
       AND PatientMaster.SatID = @SatID
       AND IUIUterusOvaries.IUIID = @IUIID`,
    params
  );
  const uterus = toRows(uterusResult);

  if (uterus[0]) {
    const idOff = rowVal(uterus[0], 'IUIIDOff');
    if (!idOff) {
      const prefix = `IUI${satId}${patId}`;
      uterus[0].IUIIDOff =
        iuiId.toUpperCase().startsWith(prefix.toUpperCase()) && iuiId.length > prefix.length
          ? iuiId.slice(prefix.length)
          : '1';
    }
  }

  let follicular = await tryText(
    `SELECT * FROM IUIFollicularStudy
     WHERE IUIID = @IUIID AND PatID = @PatID AND SatID = @SatID
       AND IUIFSID IN (
         SELECT MIN(IUIFSID) FROM IUIFollicularStudy
         WHERE IUIID = @IUIID AND PatID = @PatID AND SatID = @SatID
         GROUP BY CONVERT(date, IUIFSDate), IUIFSDay, IUIFSEndoThickness, IUIFSCXMucus,
                  IUIFSLtRd, IUIFSRtRd, IUIFSLtOveryFollicle, IUIFSRtOveryFollicle, IUIFSRemark
       )
     ORDER BY IUIFSDate, IUIFSDay`,
    params
  );
  if (!follicular.length) {
    follicular = await tryText(
      `SELECT * FROM IUIFollicularStudy
       WHERE IUIID = @IUIID AND PatID = @PatID AND SatID = @SatID
       ORDER BY IUIFSDate, IUIFSDay`,
      params
    );
  }

  let analysis: ReportRow[] = [];
  try {
    analysis = toRows(await executeText<ReportRow>(`${IUI_ANALYSIS_CORE}${IUI_ANALYSIS_HSA_COLS}${IUI_ANALYSIS_PREP_COLS}${IUI_ANALYSIS_FROM}`, params));
  } catch {
    try {
      analysis = toRows(await executeText<ReportRow>(`${IUI_ANALYSIS_CORE}${IUI_ANALYSIS_HSA_COLS}${IUI_ANALYSIS_FROM}`, params));
    } catch {
      analysis = toRows(await executeText<ReportRow>(`${IUI_ANALYSIS_CORE}${IUI_ANALYSIS_FROM}`, params));
    }
  }

  const firstUterus = uterus[0] || {};
  const firstAnalysis = analysis[0] || {};
  const indication =
    rowVal(firstAnalysis, 'IUIIndicationName', 'IndicationName') || indicationFromLabel(label);
  const iuiKind = iuiKindFromIndication(indication);
  const pickCount = iuiKind === 'Double IUI' ? 2 : 1;
  const pickedAnalysis = analysis.slice(0, pickCount);

  const upperInd = indication.toUpperCase().replace(/\s+/g, '');
  const isHsa = upperInd.includes('HSA');
  const isSqa = upperInd.includes('SQA');

  for (const row of pickedAnalysis) {
    const normal = Number(rowVal(row, 'IUIANMPH1')) || 0;
    const abnormal = Number(rowVal(row, 'IUIAAbnormalForms')) || 0;
    if (abnormal <= 0 && normal > 0) {
      row.IUIAAbnormalForms = Math.max(0, 100 - normal);
    }

    if (isHsa || isSqa) {
      let imgPath = rowVal(row, 'IUIAMicroscopicImage');
      if (isHsa && !imgPath) {
        const mediaRows = await tryText(
          `SELECT TOP 1 MediaFile FROM Media
           WHERE PatID = @PatID AND (CycID = @IUIID OR LOWER(MediaFileName) LIKE '%semen%' OR MediaFileCatID = 2)
           ORDER BY MediaID DESC`,
          [{ name: '@PatID', value: patId }, { name: '@IUIID', value: iuiId }]
        );
        imgPath = rowVal(mediaRows[0] || {}, 'MediaFile');
      }
      row.MicroscopicImageUrl = resolveMicroscopicImageUrl(imgPath);
      if (isSqa) {
        row.MicroscopicImage24Url = resolveMicroscopicImageUrl(rowVal(row, 'IUIAMicroscopicImage24'));
        row.MicroscopicImage48Url = resolveMicroscopicImageUrl(rowVal(row, 'IUIAMicroscopicImage48'));
      }
    }
  }

  return {
    iuiId,
    indication,
    iuiKind,
    uterusFlags: joinFlags(firstUterus, [
      ['IUIUNS', 'Uterus Not Seen'],
      ['IUIUN', 'Normal'],
      ['IUIUEA', 'Enlarged'],
      ['IUIURf', 'RF'],
      ['IUIURv', 'RV'],
    ]),
    echoPattern: joinFlags(firstUterus, [
      ['IUIUEPHomo', 'Homogeneous'],
      ['IUIUEPHetro', 'Hetrogeneous'],
    ]),
    sections: [
      { name: 'Patient / Uterus & Ovaries', rows: uterus },
      { name: 'Follicular Study', rows: follicular },
      { name: 'IUI Analysis', rows: pickedAnalysis },
    ],
  };
}

export function getCycleCategoryDisplay(rawType: string): string {
  const code = resolveArtCycleCode(rawType);
  switch (code) {
    case 'Fresh':
      return 'Fresh Cycle';
    case 'FET':
      return 'Frozen Thaw Cycle';
    case 'FrozenOocytes':
      return 'Frozen Oocyte Donor';
    case 'FrozenOocyteSelf':
      return 'Frozen Oocyte Self';
    case 'ThawOocytes':
      return 'Thaw Oocyte';
    case 'ER':
      return 'Embryo Recipient';
    case 'OD':
      return 'Oocyte Donor';
    case 'OR':
      return 'Oocyte Recipient';
    default: {
      const cleaned = (rawType || '').trim();
      if (cleaned) {
        const dashIdx = cleaned.lastIndexOf(' - ');
        if (dashIdx > 0) return cleaned.slice(0, dashIdx).trim();
        return cleaned;
      }
      return 'General';
    }
  }
}

export async function listArtCycles(patId: number, satId: number): Promise<ArtCycleOption[]> {
  const cycleNum = (cycId: string) => {
    const match = (cycId || '').match(/\d+/);
    return match ? parseInt(match[0], 10) : Number.MAX_SAFE_INTEGER;
  };
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  const rows = await runSp('spPatientCycle', '@PatID,@SatID,@QueryIndex', [patId, satId, 1]);
  if (!rows.length && !isDbConfigured()) {
    return [
      { id: 'C41--Farah Mohammed Khan', label: 'C41 · Fresh Cycle — Farah Mohammed Khan', cycleId: 'C41', patientName: 'Farah Mohammed Khan', category: 'Fresh Cycle', cycleCode: 'Fresh' },
      { id: 'C410--Farah Mohammed Khan', label: 'C410 · Fresh Cycle — Farah Mohammed Khan', cycleId: 'C410', patientName: 'Farah Mohammed Khan', category: 'Fresh Cycle', cycleCode: 'Fresh' },
      { id: 'C412--Farah Mohammed Khan', label: 'C412 · Frozen Thaw Cycle — Farah Mohammed Khan', cycleId: 'C412', patientName: 'Farah Mohammed Khan', category: 'Frozen Thaw Cycle', cycleCode: 'FET' },
      { id: 'C413--Farah Mohammed Khan', label: 'C413 · Embryo Recipient — Farah Mohammed Khan', cycleId: 'C413', patientName: 'Farah Mohammed Khan', category: 'Embryo Recipient', cycleCode: 'ER' },
      { id: 'C414--Farah Mohammed Khan', label: 'C414 · Oocyte Recipient — Farah Mohammed Khan', cycleId: 'C414', patientName: 'Farah Mohammed Khan', category: 'Oocyte Recipient', cycleCode: 'OR' },
      { id: 'C416--Farah Mohammed Khan', label: 'C416 · Frozen Oocyte Donor — Farah Mohammed Khan', cycleId: 'C416', patientName: 'Farah Mohammed Khan', category: 'Frozen Oocyte Donor', cycleCode: 'FrozenOocytes' },
    ];
  }

  const options = rows
    .map<ArtCycleOption | null>((row) => {
      const rawId = rowVal(row, 'patid', 'PatID', 'PATID');
      if (!rawId || rawId === '0') return null;

      const parsedCycFromRaw = rawId.includes('--') ? rawId.split('--')[0].trim() : '';
      const cycId = rowVal(row, 'CycID', 'cycid') || parsedCycFromRaw;
      const rawPatFromRaw = rawId.includes('--') ? rawId.split('--').slice(1).join('--').replace(/\s*\([^)]*\)\s*$/, '').trim() : '';
      const patName = rowVal(row, 'PatName', 'patname') || rawPatFromRaw;
      const rawTypeFromRaw = rawId.match(/\(([^)]+)\)\s*$/)?.[1] || '';
      const rawType = rowVal(row, 'CycOType', 'cycotype') || rawTypeFromRaw;
      const code = resolveArtCycleCode(rawType);
      const catDisplay = getCycleCategoryDisplay(rawType);
      const rawDate = rowVal(row, 'CycODate', 'cycodate');
      let dateText = '';
      if (rawDate) {
        const parsed = parseSummaryDate(rawDate);
        dateText = parsed
          ? `${String(parsed.getDate()).padStart(2, '0')} ${months[parsed.getMonth()]} ${parsed.getFullYear()}`
          : rawDate;
      }

      const id = cycId ? `${cycId}--${patName}` : rawId;
      const parts = [cycId || rawId, catDisplay, dateText].filter(Boolean);
      const label = patName ? `${parts.join(' · ')} — ${patName}` : parts.join(' · ');

      return {
        id,
        label,
        cycleId: cycId || undefined,
        patientName: patName || undefined,
        category: catDisplay,
        cycleCode: code,
        date: dateText || undefined,
      };
    })
    .filter((row): row is ArtCycleOption => row !== null);

  return options.sort((a, b) => cycleNum(a.cycleId || '') - cycleNum(b.cycleId || '') || (a.cycleId || '').localeCompare(b.cycleId || ''));
}

const ART_CODE_BY_TYPE = ['Fresh', 'FET', 'FrozenOocytes', 'ThawOocytes', 'ER', 'OD', 'OR'] as const;

function resolveArtCycleCode(rawType: string): string {
  const t = (rawType || '').trim();
  if (!t) return 'Fresh';
  const exact = ['ER', 'OR', 'OD', 'Fresh', 'FET', 'FrozenOocyteSelf', 'FrozenOocytes', 'ThawOocytes'];
  const hit = exact.find((code) => code.toLowerCase() === t.toLowerCase());
  if (hit) return hit;
  if (/embryo rec/i.test(t) || /^er[\s(+-]/i.test(t) || /er\+et/i.test(t)) return 'ER';
  if (/oocyte rec/i.test(t) || /^or[\s(+-]/i.test(t) || /or\+et/i.test(t)) return 'OR';
  if (/frozen oocyte self|frozenocyteself|frzosc|frz self/i.test(t) || /^frozen oocyte s/i.test(t)) return 'FrozenOocyteSelf';
  if (/frozen oocyte|oocyte freez|\(of\)|\(fzo\)|frz fzo/i.test(t) || /^(of|fzo)$/i.test(t)) return 'FrozenOocytes';
  if (/oocyte don/i.test(t) || /^od[\s(-]/i.test(t)) return 'OD';
  if (/frozen thaw|\(fet\)/i.test(t)) return 'FET';
  if (/thaw oocyte|\(tho\)|tho\+et/i.test(t) || /^tho$/i.test(t) || /^tho[+-]/i.test(t)) return 'ThawOocytes';
  if (/fresh|\(fr\)|op\+et/i.test(t) || /^(op|op\+)$/i.test(t)) return 'Fresh';
  return 'Fresh';
}

function typeFromArtCode(code: string): ArtCycleTypeIndex {
  switch (code) {
    case 'FET':
      return 1;
    case 'FrozenOocytes':
    case 'FrozenOocyteSelf':
      return 2;
    case 'ThawOocytes':
      return 3;
    case 'ER':
      return 4;
    case 'OD':
      return 5;
    case 'OR':
      return 6;
    default:
      return 0;
  }
}

function artSheetCopy(code: string): { sheetTitle: string; sheetSubtitle: string } {
  switch (code) {
    case 'FET':
      return { sheetTitle: 'ART CYCLE SUMMARY - FET', sheetSubtitle: 'Frozen Embryo Transfer' };
    case 'FrozenOocyteSelf':
      return { sheetTitle: 'ART CYCLE SUMMARY - Frozen Oocyte Self', sheetSubtitle: 'Frozen Oocyte Self' };
    case 'FrozenOocytes':
      return { sheetTitle: 'ART CYCLE SUMMARY - Frozen Oocyte Donor', sheetSubtitle: 'Frozen Oocyte Donor' };
    case 'ThawOocytes':
      return { sheetTitle: 'ART CYCLE SUMMARY - THO+ET', sheetSubtitle: 'Thaw Oocyte + Embryo Transfer' };
    case 'ER':
      return { sheetTitle: 'ART CYCLE SUMMARY - ER+ET', sheetSubtitle: 'Embryo Recipient + Embryo Transfer' };
    case 'OD':
      return { sheetTitle: 'ART CYCLE SUMMARY - OD', sheetSubtitle: 'Oocyte Donor' };
    case 'OR':
      return { sheetTitle: 'ART CYCLE SUMMARY - OR+ET', sheetSubtitle: 'Oocyte Recipient + Embryo Transfer' };
    default:
      return { sheetTitle: 'ART CYCLE SUMMARY - OP+ET', sheetSubtitle: 'Oocyte Pick Up + Embryo Transfer' };
  }
}

function countOf(value: unknown): number {
  const amount = Number(value);
  return Number.isFinite(amount) ? amount : 0;
}

function gameteColumn(source: unknown): 0 | 1 {
  return String(source ?? '').toUpperCase().includes('ICSI') ? 1 : 0;
}

function stageRows(stages: string[], counts: number[][]): ReportRow[] {
  return stages.map((Stage, index) => ({ Stage, IVF: counts[index][0], ICSI: counts[index][1] }));
}

async function patientIdForCycle(cycId: string): Promise<number> {
  const rows = await tryText(
    `SELECT TOP 1 PatID FROM CycOutCome WHERE LTRIM(RTRIM(CycID)) = @cycId`,
    [{ name: '@cycId', value: cycId }]
  );
  return countOf(rows[0]?.PatID);
}

function cleanTreatmentHtml(rawHtml: unknown): string {
  const raw = String(rawHtml ?? '').trim();
  if (!raw) return '';
  let text = raw.replace(/<\/?o:p[^>]*>/gi, '');
  text = text.replace(/<br\s*\/?>/gi, '\n');
  text = text.replace(/<\/p>/gi, '\n');
  text = text.replace(/<\/div>/gi, '\n');
  text = text.replace(/<\/tr>/gi, '\n');
  text = text.replace(/<\/td>/gi, ' | ');
  text = text.replace(/<[^>]+>/g, '');
  text = text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .join('\n');
}

function cleanSummaryRows(sections: ReportSection[]): void {
  const summary = sections.find((item) =>
    ['Patient Summary', 'FET Summary', 'Embryo Summary', 'Oocyte Summary'].includes(item.name)
  );
  if (!summary) return;
  for (const row of summary.rows) {
    for (const col of ['TreatMent', 'Treatment', 'CycOTreatment', 'PostTreat', 'CycOPostTreat']) {
      if (row[col] != null) row[col] = cleanTreatmentHtml(row[col]);
    }
    for (const nameCol of ['PatName', 'patHusbName', 'PatHusbName']) {
      if (typeof row[nameCol] === 'string') {
        row[nameCol] = row[nameCol].trim().replace(/\s+/g, ' ');
      }
    }
  }
}

function parseClockToMs(value: unknown): number {
  if (!value) return 0;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return (value.getHours() * 3600 + value.getMinutes() * 60 + value.getSeconds()) * 1000;
  }
  const text = String(value).trim();
  if (!text) return 0;
  const hhmm = text.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?/i);
  if (hhmm) {
    let h = Number(hhmm[1]);
    const m = Number(hhmm[2]);
    const s = Number(hhmm[3] || 0);
    const ampm = (hhmm[4] || '').toUpperCase();
    if (ampm === 'PM' && h < 12) h += 12;
    if (ampm === 'AM' && h === 12) h = 0;
    return (h * 3600 + m * 60 + s) * 1000;
  }
  return 0;
}

function combineDateAndClock(dateVal: unknown, timeVal: unknown): Date | null {
  const base = parseSummaryDate(dateVal);
  if (!base) return null;
  const clockMs = parseClockToMs(timeVal);
  if (clockMs > 0) {
    return new Date(base.getFullYear(), base.getMonth(), base.getDate(), 0, 0, 0, clockMs);
  }
  return base;
}

function applyTransferDateTime(row: ReportRow, column: string, noteVal: unknown): void {
  const noteWhen = parseSummaryDate(noteVal);
  if (!noteWhen) return;
  const existing = parseSummaryDate(row[column]);
  if (!existing) {
    row[column] = noteWhen;
  } else if (
    (noteWhen.getHours() > 0 || noteWhen.getMinutes() > 0) &&
    existing.getHours() === 0 &&
    existing.getMinutes() === 0
  ) {
    row[column] = new Date(
      existing.getFullYear(),
      existing.getMonth(),
      existing.getDate(),
      noteWhen.getHours(),
      noteWhen.getMinutes(),
      noteWhen.getSeconds()
    );
  }
}

async function enrichSummaryDatesFromMonitoring(sections: ReportSection[], cycId: string): Promise<void> {
  const summary = sections.find((item) =>
    ['Patient Summary', 'FET Summary', 'Embryo Summary', 'Oocyte Summary'].includes(item.name)
  );
  const row = summary?.rows[0];
  if (!row) return;
  const patId = countOf(row.PatID) || (await patientIdForCycle(cycId));
  if (!patId) return;

  const opuRows = await tryText(
    `SELECT TOP 1 CycMCRDOvumDate, CycMCRDOvumTime
     FROM CycMonitoringChartRemDay
     WHERE PatID = @PatID AND LTRIM(RTRIM(CycID)) = LTRIM(RTRIM(@CycID))
       AND CycMCRDOvum = 1 AND CycMCRDOvumDate IS NOT NULL
     ORDER BY CycMCRDDate DESC`,
    [{ name: '@PatID', value: patId }, { name: '@CycID', value: cycId }]
  );
  let opuDate = combineDateAndClock(opuRows[0]?.CycMCRDOvumDate, opuRows[0]?.CycMCRDOvumTime);
  const hadTime = Boolean(opuRows[0]?.CycMCRDOvumTime && parseClockToMs(opuRows[0]?.CycMCRDOvumTime) > 0);
  if (opuDate) row.OPUDoneOn = opuDate;

  if (!hadTime && row.OPUDoneOn) {
    const existingOpu = parseSummaryDate(row.OPUDoneOn);
    if (existingOpu) {
      const timeMatch = await tryText(
        `SELECT TOP 1 CycMCRDOvumTime
         FROM CycMonitoringChartRemDay
         WHERE PatID = @PatID AND CycMCRDOvum = 1
           AND CONVERT(date, CycMCRDOvumDate) = CONVERT(date, @OpuDate)
         ORDER BY CASE WHEN LTRIM(RTRIM(CycID)) = LTRIM(RTRIM(@CycID)) THEN 0 ELSE 1 END, CycMCRDDate DESC`,
        [{ name: '@PatID', value: patId }, { name: '@CycID', value: cycId }, { name: '@OpuDate', value: existingOpu }]
      );
      if (timeMatch[0]?.CycMCRDOvumTime) {
        opuDate = combineDateAndClock(existingOpu, timeMatch[0].CycMCRDOvumTime);
        if (opuDate) row.OPUDoneOn = opuDate;
      }
    }
  }

  const etNote = await tryText(
    `SELECT TOP 1 COALESCE(ETTNDate, ETCycleDate) AS ETDate
     FROM ETTransferNote
     WHERE PatID = @PatID AND LTRIM(RTRIM(CycID)) = LTRIM(RTRIM(@CycID))
     ORDER BY ETTNID DESC`,
    [{ name: '@PatID', value: patId }, { name: '@CycID', value: cycId }]
  );
  if (etNote[0]?.ETDate) applyTransferDateTime(row, 'ETDate', etNote[0].ETDate);

  const btNote = await tryText(
    `SELECT TOP 1 COALESCE(BTTNDate, BTCycleDate) AS BTDate
     FROM BTTransferNote
     WHERE PatID = @PatID AND LTRIM(RTRIM(CycID)) = LTRIM(RTRIM(@CycID))
     ORDER BY BTTNID DESC`,
    [{ name: '@PatID', value: patId }, { name: '@CycID', value: cycId }]
  );
  if (btNote[0]?.BTDate) applyTransferDateTime(row, 'BTDate', btNote[0].BTDate);
}

async function enrichAspiratedTotal(sections: ReportSection[], cycId: string): Promise<void> {
  const summary = sections.find((item) => item.name === 'Patient Summary');
  const row = summary?.rows[0];
  if (!row) return;
  if (countOf(row.AspTotal) > 0) return;

  const patId = countOf(row.PatID) || (await patientIdForCycle(cycId));
  if (!patId) return;

  const ret = await tryText(
    `SELECT TOP 1 ISNULL(TotalEggCount,0) AS TotalEggCount,
            ISNULL(CycRFDLOvary,0)+ISNULL(CycRFDROvary,0) AS OvaryTotal,
            ISNULL(CycRIVF,0)+ISNULL(CycRICSI,0)+ISNULL(CycRGift,0)+ISNULL(CycRZift,0)+ISNULL(CycRDamaged,0) AS SplitTotal
     FROM CycRetrieval
     WHERE PatID = @PatID AND LTRIM(RTRIM(CycID)) = LTRIM(RTRIM(@CycID))
     ORDER BY CASE WHEN ISNULL(CycRUToRcpt,0)=0 THEN 0 ELSE 1 END, CycRID DESC`,
    [{ name: '@PatID', value: patId }, { name: '@CycID', value: cycId }]
  );
  let total = 0;
  if (ret[0]) {
    total = countOf(ret[0].TotalEggCount) || countOf(ret[0].OvaryTotal) || countOf(ret[0].SplitTotal);
  }
  if (total <= 0) {
    total = countOf(row.RIVF) + countOf(row.RICSI);
  }
  for (const r of summary.rows) {
    r.AspTotal = String(total);
  }
}

async function loadRefrozenLocations(patId: number, cycId: string): Promise<ReportRow[]> {
  if (patId <= 0 || !cycId) return [];
  const params = [{ name: '@PatID', value: patId }, { name: '@CycID', value: cycId }];
  const embryos = await tryText(
    `SELECT 'Embryo' AS Type, ISNULL(ETEDSource,'') AS Source, LTRIM(RTRIM(ISNULL(ETEDLocation,''))) AS Location,
            'Frozen' AS Status,
            CASE ETEDCeller WHEN 1 THEN '2' WHEN 2 THEN '3' WHEN 3 THEN '4' WHEN 4 THEN '5'
              WHEN 5 THEN '6' WHEN 6 THEN '7' WHEN 7 THEN '8' WHEN 8 THEN '9' WHEN 9 THEN '10' ELSE 'Multi' END AS celler,
            CASE ETEDGrade WHEN 1 THEN 'I' WHEN 2 THEN 'II' WHEN 3 THEN 'III' WHEN 4 THEN 'IV' ELSE '' END AS Grade,
            '' AS TE, ISNULL(ETEDRemark,'') AS Remark
     FROM ETEmbryoDetailsGrid
     WHERE PatID = @PatID AND LTRIM(RTRIM(ISNULL(ETEDLocation,''))) <> ''
       AND (
         (LTRIM(RTRIM(ISNULL(ETEDThawCycleID,''))) = LTRIM(RTRIM(@CycID)) AND ISNULL(ETEDThawAction,0) = 2)
         OR (LTRIM(RTRIM(CycID)) = LTRIM(RTRIM(@CycID)) AND ISNULL(ETEDAction,0) = 2)
       )`,
    params
  );
  const blasts = await tryText(
    `SELECT 'Blastocyst' AS Type, ISNULL(BTBDSource,'') AS Source, LTRIM(RTRIM(ISNULL(BTBDLocation,''))) AS Location,
            'Frozen' AS Status,
            CAST(BTBDCeller AS varchar(50)) AS celler,
            CASE BTBDGrade WHEN 1 THEN 'A' WHEN 2 THEN 'B' WHEN 3 THEN 'C' ELSE '' END AS Grade,
            CASE BTTEGrade WHEN 1 THEN 'A' WHEN 2 THEN 'B' WHEN 3 THEN 'C' ELSE '' END AS TE,
            ISNULL(BTBDRemark,'') AS Remark
     FROM BTBlastocystDetailsGrid
     WHERE PatID = @PatID AND LTRIM(RTRIM(ISNULL(BTBDLocation,''))) <> ''
       AND (
         (LTRIM(RTRIM(ISNULL(BTBDThawCycleID,''))) = LTRIM(RTRIM(@CycID)) AND ISNULL(BTBDThawAction,0) = 2)
         OR (LTRIM(RTRIM(CycID)) = LTRIM(RTRIM(@CycID)) AND ISNULL(BTBDAction,0) = 2)
       )`,
    params
  );
  return [...embryos, ...blasts];
}

async function resolveEmbryoOrigin(patId: number, cycId: string): Promise<string> {
  if (patId <= 0 || !cycId) return '';
  const params = [{ name: '@PatID', value: patId }, { name: '@CycID', value: cycId }];
  const cycRows = await tryText(
    `SELECT TOP 1 ISNULL(CycOType,'') AS CycOType FROM CycOutCome WHERE PatID = @PatID AND LTRIM(RTRIM(CycID)) = LTRIM(RTRIM(@CycID))`,
    params
  );
  const cycType = rowVal(cycRows[0] || {}, 'CycOType');
  const code = resolveArtCycleCode(cycType);
  if (code === 'ER' || /embryo recip/i.test(cycType)) return 'Embryo Recipient';

  const srcRows = await tryText(
    `SELECT DISTINCT ISNULL(o.CycOType,'') AS SrcType
     FROM ETEmbryoDetailsGrid e
     LEFT JOIN CycOutCome o ON o.PatID = e.PatID AND LTRIM(RTRIM(o.CycID)) = LTRIM(RTRIM(e.CycID))
     WHERE e.PatID = @PatID AND LTRIM(RTRIM(ISNULL(e.ETEDThawCycleID,''))) = LTRIM(RTRIM(@CycID))
     UNION
     SELECT DISTINCT ISNULL(o.CycOType,'') AS SrcType
     FROM BTBlastocystDetailsGrid b
     LEFT JOIN CycOutCome o ON o.PatID = b.PatID AND LTRIM(RTRIM(o.CycID)) = LTRIM(RTRIM(b.CycID))
     WHERE b.PatID = @PatID AND LTRIM(RTRIM(ISNULL(b.BTBDThawCycleID,''))) = LTRIM(RTRIM(@CycID))`,
    params
  );
  for (const r of srcRows) {
    const srcType = rowVal(r, 'SrcType');
    const srcCode = resolveArtCycleCode(srcType);
    if (srcCode === 'OD' || srcCode === 'OR' || /donor/i.test(srcType)) return 'Donor Egg';
  }
  if (code === 'FET' || /frozen thaw/i.test(cycType)) return 'Self';
  return '';
}

function applyEmbryoOrigin(sections: ReportSection[], origin: string): void {
  if (!origin) return;
  for (const s of sections) {
    if (['Patient Summary', 'FET Summary', 'Embryo Summary'].includes(s.name)) {
      for (const r of s.rows) r.EmbryoOrigin = origin;
    }
  }
}

async function loadFetThawOutcome(patId: number, cycId: string): Promise<ReportRow[]> {
  const stages = [
    'Embryos Thawed',
    'Embryos Survived',
    'Embryos Stuck',
    'Embryos Transferred',
    'Embryos Discarded',
    'Embryos For Research',
    'Embryos kept for blastocyst',
    'Blastocyst Transferred',
  ];
  const counts = stages.map(() => [0, 0]);
  if (patId > 0 && cycId) {
    try {
      const embryos = await executeText<ReportRow>(
        `SELECT ISNULL(ETEDSource,'') AS Src, ISNULL(ETEDAfterAction,0) AS AfterAct, ISNULL(ETEDThawAction,0) AS ThawAct,
                LTRIM(RTRIM(ISNULL(ETEDThawCycleID,''))) AS ThawCyc
         FROM ETEmbryoDetailsGrid
         WHERE PatID = @PatID
           AND (LTRIM(RTRIM(CycID)) = LTRIM(RTRIM(@CycID))
             OR LTRIM(RTRIM(ISNULL(ERCycleID,''))) = LTRIM(RTRIM(@CycID))
             OR LTRIM(RTRIM(ISNULL(ETEDThawCycleID,''))) = LTRIM(RTRIM(@CycID)))`,
        [{ name: '@PatID', value: patId }, { name: '@CycID', value: cycId }]
      );
      for (const row of embryos.recordset || []) {
        if (String(row.ThawCyc ?? '').trim().toLowerCase() !== cycId.toLowerCase()) continue;
        if (countOf(row.AfterAct) === 0) continue;
        const col = gameteColumn(row.Src);
        const after = countOf(row.AfterAct);
        const thawAct = countOf(row.ThawAct);
        counts[0][col] += 1;
        if (after === 1) counts[1][col] += 1;
        if (thawAct === 3) counts[2][col] += 1;
        if (thawAct === 1) counts[3][col] += 1;
        if (thawAct === 5) counts[4][col] += 1;
        if (thawAct === 7) counts[5][col] += 1;
        if (thawAct === 4) counts[6][col] += 1;
      }
      const blasts = await executeText<ReportRow>(
        `SELECT ISNULL(BTBDSource,'') AS Src, ISNULL(BTBDAction,0) AS Act, ISNULL(BTBDThawAction,0) AS ThawAct,
                LTRIM(RTRIM(ISNULL(BTBDThawCycleID,''))) AS ThawCyc, LTRIM(RTRIM(ISNULL(CycID,''))) AS OwnCyc
         FROM BTBlastocystDetailsGrid
         WHERE PatID = @PatID
           AND (LTRIM(RTRIM(CycID)) = LTRIM(RTRIM(@CycID))
             OR LTRIM(RTRIM(ISNULL(ERBCycleID,''))) = LTRIM(RTRIM(@CycID))
             OR LTRIM(RTRIM(ISNULL(BTBDThawCycleID,''))) = LTRIM(RTRIM(@CycID)))`,
        [{ name: '@PatID', value: patId }, { name: '@CycID', value: cycId }]
      );
      for (const row of blasts.recordset || []) {
        const col = gameteColumn(row.Src);
        const thawedHere = String(row.ThawCyc ?? '').trim().toLowerCase() === cycId.toLowerCase();
        const ownedHere = String(row.OwnCyc ?? '').trim().toLowerCase() === cycId.toLowerCase();
        if (thawedHere && countOf(row.ThawAct) === 1) counts[7][col] += 1;
        if (ownedHere && countOf(row.Act) === 1) counts[7][col] += 1;
      }
    } catch {
      // Keep the FET stage rows so the sheet still switches layout.
    }
  }
  return stageRows(stages, counts);
}

function normalizeErSourceLabels(rows: ReportRow[]): ReportRow[] {
  return rows.map((row) => {
    const raw = rowVal(row, 'ETEDSource', 'Source');
    if (/icsi|ivf/i.test(raw)) return row;
    const code = resolveArtCycleCode(raw);
    if (code === 'FET' || code === 'ER' || /frozen/i.test(raw)) {
      return { ...row, ETEDSource: 'FET' };
    }
    if (code === 'Fresh' || /fresh/i.test(raw)) {
      return { ...row, ETEDSource: 'Fresh' };
    }
    return row;
  });
}

async function buildErCellerFallback(patId: number, cycId: string, blastocyst: boolean, frozenOnly: boolean): Promise<ReportRow[]> {
  if (patId <= 0 || !cycId) return [];
  const sql = blastocyst
    ? `SELECT ISNULL(e.BTBDSource,'') AS Src, ISNULL(e.BTBDAction,0) AS Act,
              ISNULL(e.BTBDAfterAction,0) AS AfterAct, ISNULL(e.BTBDThawCycleID,'') AS ThawCyc,
              ISNULL(oc.CycOType,'') AS CycOType,
              CAST(e.BTBDCeller AS varchar(50)) AS celler,
              CASE e.BTBDGrade WHEN 1 THEN 'A' WHEN 2 THEN 'B' WHEN 3 THEN 'C' ELSE '' END AS Grade,
              RIGHT(ISNULL(e.BTBDLocation,''), 2) AS Straw,
              ISNULL(e.BTBDRemark,'') AS Remark,
              CASE e.BTTEGrade WHEN 1 THEN 'A' WHEN 2 THEN 'B' WHEN 3 THEN 'C' ELSE '' END AS TE
       FROM BTBlastocystDetailsGrid e
       LEFT JOIN CycOutCome oc ON oc.PatID = e.PatID AND oc.SatID = e.SatID
         AND LTRIM(RTRIM(oc.CycID)) = LTRIM(RTRIM(
              CASE WHEN ISNULL(e.BTBDThawCycleID,'') NOT IN ('','Cyc000') THEN e.BTBDThawCycleID ELSE e.CycID END))
       WHERE e.PatID = @PatID
         AND (${frozenOnly ? '1=1' : `
              LTRIM(RTRIM(e.CycID)) = LTRIM(RTRIM(@CycID))
           OR LTRIM(RTRIM(ISNULL(e.ERBCycleID,''))) = LTRIM(RTRIM(@CycID))
           OR LTRIM(RTRIM(ISNULL(e.BTBDThawCycleID,''))) = LTRIM(RTRIM(@CycID))`})`
    : `SELECT ISNULL(e.ETEDSource,'') AS Src, ISNULL(e.ETEDAction,0) AS Act,
              ISNULL(e.ETEDAfterAction,0) AS AfterAct, ISNULL(e.ETEDThawCycleID,'') AS ThawCyc,
              ISNULL(oc.CycOType,'') AS CycOType,
              CASE e.ETEDCeller WHEN 1 THEN '2' WHEN 2 THEN '3' WHEN 3 THEN '4' WHEN 4 THEN '5'
                WHEN 5 THEN '6' WHEN 6 THEN '7' WHEN 7 THEN '8' WHEN 8 THEN '9' WHEN 9 THEN '10' ELSE 'Multi' END AS celler,
              CASE e.ETEDGrade WHEN 1 THEN 'I' WHEN 2 THEN 'II' WHEN 3 THEN 'III' WHEN 4 THEN 'IV' ELSE '' END AS Grade,
              RIGHT(ISNULL(e.ETEDLocation,''), 2) AS Straw,
              ISNULL(e.ETEDRemark,'') AS Remark,
              '' AS TE
       FROM ETEmbryoDetailsGrid e
       LEFT JOIN CycOutCome oc ON oc.PatID = e.PatID AND oc.SatID = e.SatID
         AND LTRIM(RTRIM(oc.CycID)) = LTRIM(RTRIM(
              CASE WHEN ISNULL(e.ETEDThawCycleID,'') NOT IN ('','Cyc000') THEN e.ETEDThawCycleID ELSE e.CycID END))
       WHERE e.PatID = @PatID
         AND (${frozenOnly ? '1=1' : `
              LTRIM(RTRIM(e.CycID)) = LTRIM(RTRIM(@CycID))
           OR LTRIM(RTRIM(ISNULL(e.ERCycleID,''))) = LTRIM(RTRIM(@CycID))
           OR LTRIM(RTRIM(ISNULL(e.ETEDThawCycleID,''))) = LTRIM(RTRIM(@CycID))`})`;

  const found = await tryText(sql, [{ name: '@PatID', value: patId }, { name: '@CycID', value: cycId }]);
  const out: ReportRow[] = [];
  for (const src of found) {
    const act = countOf(src.Act);
    if (frozenOnly && act !== 2) continue;
    if (!frozenOnly && act !== 1) continue;
    const afterAct = countOf(src.AfterAct);
    const thawCyc = String(src.ThawCyc ?? '').trim();
    const code = resolveArtCycleCode(String(src.CycOType ?? ''));
    const isFrozenPath =
      act === 2 ||
      afterAct !== 0 ||
      (thawCyc !== '' && thawCyc.toUpperCase() !== 'CYC000') ||
      code === 'FET' ||
      code === 'ER';
    const srcVal = String(src.Src ?? '').trim();
    out.push({
      ETEDSource: srcVal || (isFrozenPath ? 'FET' : 'Fresh'),
      celler: src.celler,
      Grade: src.Grade,
      Straw: src.Straw,
      Remark: src.Remark,
      TE: src.TE,
    });
  }
  return out;
}

async function loadErDonorSemen(patId: number, cycId: string): Promise<ReportRow[]> {
  if (patId <= 0 || !cycId) return [];
  const cycAnalysis = await tryText(
    `SELECT TOP 1 a.*
     FROM CycAnalysis a
     WHERE LTRIM(RTRIM(a.CycID)) = LTRIM(RTRIM(@CycID)) AND a.PatID = @PatID
     ORDER BY a.CycAID DESC`,
    [{ name: '@CycID', value: cycId }, { name: '@PatID', value: patId }]
  );
  const analysisRow = cycAnalysis[0];
  const freezingId = rowVal(analysisRow || {}, 'CycAFreezingId');

  let donorRow: ReportRow | undefined = (
    await tryText(
      `SELECT TOP 1 sd.*, COALESCE(co.CycODate, iui.IUIADate) AS Thawdate
       FROM SemenDonor sd
       LEFT JOIN CycOutCome co ON sd.IUIThawID = co.CycID
       LEFT JOIN IUIAnalysis iui ON sd.IUIThawID = iui.IUIID
       WHERE LTRIM(RTRIM(ISNULL(sd.IUIThawID, ''))) = @ThawId
       ORDER BY sd.sdDonorIDSrno DESC`,
      [{ name: '@ThawId', value: cycId }]
    )
  )[0];

  if (!donorRow && freezingId && freezingId !== '0') {
    const baseKey = freezingId.replace(/^SD-?/i, '').trim();
    donorRow = (
      await tryText(
        `SELECT TOP 1 sd.*, COALESCE(co.CycODate, iui.IUIADate) AS Thawdate
         FROM SemenDonor sd
         LEFT JOIN CycOutCome co ON sd.IUIThawID = co.CycID
         LEFT JOIN IUIAnalysis iui ON sd.IUIThawID = iui.IUIID
         WHERE CAST(sd.sdDonorIDSrno AS VARCHAR(50)) = @LookupKey
            OR LTRIM(RTRIM(ISNULL(sd.sdLocation, ''))) = @LookupKey
            OR LTRIM(RTRIM(ISNULL(sd.sdDonorID, ''))) = @LookupKey
            OR LTRIM(RTRIM(ISNULL(sd.IUIThawID, ''))) = @LookupKey
            OR LTRIM(RTRIM(ISNULL(sd.sdLocation, ''))) = @BaseKey
            OR LTRIM(RTRIM(ISNULL(sd.sdDonorID, ''))) = @BaseKey
            OR LTRIM(RTRIM(ISNULL(sd.sdLocation, ''))) LIKE @BaseKeyLike
            OR LTRIM(RTRIM(ISNULL(sd.sdDonorID, ''))) LIKE @BaseKeyLike
         ORDER BY sd.sdDonorIDSrno DESC`,
        [
          { name: '@LookupKey', value: freezingId },
          { name: '@BaseKey', value: baseKey },
          { name: '@BaseKeyLike', value: `${baseKey}%` },
        ]
      )
    )[0];
  }
  if (!donorRow) return [];

  const srNo = countOf(donorRow.sdDonorIDSrno);
  if (srNo > 0) {
    const extra = await tryText(
      `SELECT sdGrade1, sdGrade2, sdGrade3, sdGrade4, sdAadhar, sdSemenProgMotility
       FROM SemenDonor WHERE sdDonorIDSrno = @SrNo`,
      [{ name: '@SrNo', value: srNo }]
    );
    if (extra[0]) {
      for (const k of ['sdGrade1', 'sdGrade2', 'sdGrade3', 'sdGrade4', 'sdAadhar', 'sdSemenProgMotility']) {
        if (extra[0][k] != null && donorRow[k] == null) donorRow[k] = extra[0][k];
      }
    }
  }

  const useAfter =
    Boolean(analysisRow) &&
    [
      'CycAAVol', 'CycAASperms', 'CycAAMotility', 'CycAAProgMotility',
      'CycAAGrade1', 'CycAAGrade2', 'CycAAGrade3', 'CycAAGrade4',
      'CycAAWBC', 'CycAARBC', 'CycAAECell', 'CycAARCell',
    ].some((col) => {
      const v = rowVal(analysisRow || {}, col);
      return v !== '' && Number(v) !== 0;
    });

  const pickCell = (afterCol: string, ...donorCols: string[]) => {
    if (useAfter && analysisRow) {
      const v = rowVal(analysisRow, afterCol);
      if (v) return v;
    }
    return rowVal(donorRow!, ...donorCols);
  };

  let outFreezingId = rowVal(donorRow, 'IUIThawID', 'sdSemenFreezingID', 'SemenDonorFreezingID') || rowVal(donorRow, 'sdDonorID');
  if (!outFreezingId && srNo > 0) outFreezingId = `SD${srNo}`;

  return [
    {
      FreezingId: outFreezingId,
      DonorSrNo: rowVal(donorRow, 'sdDonorIDSrno'),
      Vol: pickCell('CycAAVol', 'sdSemenQty'),
      Sperms: pickCell('CycAASperms', 'sdSemenCount'),
      Motility: pickCell('CycAAMotility', 'sdSemenMotility'),
      ProgMotility: pickCell('CycAAProgMotility', 'sdSemenProgMotility'),
      G1: pickCell('CycAAGrade1', 'sdGrade1'),
      G2: pickCell('CycAAGrade2', 'sdGrade2'),
      G3: pickCell('CycAAGrade3', 'sdGrade3'),
      G4: pickCell('CycAAGrade4', 'sdGrade4'),
      WBC: pickCell('CycAAWBC', 'sdSemenWBC'),
      RBC: pickCell('CycAARBC', 'sdSemenRBC'),
      EpithCell: pickCell('CycAAECell', 'sdEpithCell'),
      RoundCell: pickCell('CycAARCell', 'sdRoundCell'),
      Location: rowVal(donorRow, 'sdLocation'),
      FrozenDate: rowVal(donorRow, 'sdDate', 'CycSSCreationDate'),
      ThawDate: rowVal(donorRow, 'Thawdate', 'sdThawDate'),
      ThawId: rowVal(donorRow, 'IUIThawID'),
      Aadhar: rowVal(donorRow, 'sdAadhar', 'sdAdhar'),
    },
  ];
}

async function loadErGamete(patId: number, cycId: string): Promise<ReportRow[]> {
  const stages = [
    'Total Oocytes Allotted',
    'Metaphase II',
    'Embryos Cleaved',
    'Embryos Transferred',
    'Embryos Frozen',
    'Blastocyst Transferred',
    'Blastocyst Frozen',
  ];
  const counts = stages.map(() => [0, 0]);
  if (patId > 0 && cycId) {
    try {
      const params = [{ name: '@PatID', value: patId }, { name: '@CycID', value: cycId }];
      const retrieval = await executeText<ReportRow>(
        `SELECT SUM(ISNULL(CycRIVF,0)) AS RIVF, SUM(ISNULL(CycRICSI,0)) AS RICSI
         FROM CycRetrieval
         WHERE CycRURcptPatID = @PatID AND LTRIM(RTRIM(ISNULL(RecptCycId,''))) = LTRIM(RTRIM(@CycID))`,
        params
      );
      const retrieved = retrieval.recordset?.[0];
      counts[0][0] = countOf(retrieved?.RIVF);
      counts[0][1] = countOf(retrieved?.RICSI);
      const icsi = await executeText<ReportRow>(
        `SELECT TOP 1 ISNULL(ICSIOIMetaII,0) AS MII,
                ISNULL(ICSIFMetaIICleaved,0)+ISNULL(ICSIFMetaICleaved,0)+ISNULL(ICSIFGVCleaved,0) AS Cleaved,
                ISNULL(ICSIOIMetaII,0)+ISNULL(ICSIOIMetaI,0)+ISNULL(ICSIOIGV,0)+ISNULL(ICSIOIDEG,0) AS Total
         FROM ICSI WHERE PatID=@PatID AND LTRIM(RTRIM(CycID))=LTRIM(RTRIM(@CycID))`,
        params
      );
      const icsiRow = icsi.recordset?.[0];
      if (icsiRow) {
        counts[1][1] = countOf(icsiRow.MII);
        counts[2][1] = countOf(icsiRow.Cleaved);
        if (counts[0][1] === 0) counts[0][1] = countOf(icsiRow.Total);
      }
      const ivf = await executeText<ReportRow>(
        `SELECT TOP 1 ISNULL(IVFOIMetaII,0) AS MII,
                ISNULL(IVFFMetaIICleaved,0)+ISNULL(IVFFMetaICleaved,0)+ISNULL(IVFFGVCleaved,0) AS Cleaved,
                ISNULL(IVFOIMetaII,0)+ISNULL(IVFOIMetaI,0)+ISNULL(IVFOIGV,0)+ISNULL(IVFOIDEG,0) AS Total
         FROM IVF WHERE PatID=@PatID AND LTRIM(RTRIM(CycID))=LTRIM(RTRIM(@CycID))`,
        params
      );
      const ivfRow = ivf.recordset?.[0];
      if (ivfRow) {
        counts[1][0] = countOf(ivfRow.MII);
        counts[2][0] = countOf(ivfRow.Cleaved);
        if (counts[0][0] === 0) counts[0][0] = countOf(ivfRow.Total);
      }
      const embryos = await executeText<ReportRow>(
        `SELECT ISNULL(ETEDSource,'') AS Src, ISNULL(ETEDAction,0) AS Act
         FROM ETEmbryoDetailsGrid WHERE PatID=@PatID AND LTRIM(RTRIM(CycID))=LTRIM(RTRIM(@CycID))`,
        params
      );
      for (const row of embryos.recordset || []) {
        const col = gameteColumn(row.Src);
        const act = countOf(row.Act);
        if (act === 1) counts[3][col] += 1;
        if (act === 2) counts[4][col] += 1;
      }
      const blasts = await executeText<ReportRow>(
        `SELECT ISNULL(BTBDSource,'') AS Src, ISNULL(BTBDAction,0) AS Act
         FROM BTBlastocystDetailsGrid WHERE PatID=@PatID AND LTRIM(RTRIM(CycID))=LTRIM(RTRIM(@CycID))`,
        params
      );
      for (const row of blasts.recordset || []) {
        const col = gameteColumn(row.Src);
        const act = countOf(row.Act);
        if (act === 1) counts[5][col] += 1;
        if (act === 2) counts[6][col] += 1;
      }
    } catch {
      // Keep the ER stage rows so the sheet still switches layout.
    }
  }
  return stageRows(stages, counts);
}

function oocyteStage(source: unknown): 'mii' | 'mi' | 'gv' | '' {
  const text = String(source ?? '').trim().toLowerCase();
  if (text.includes('ii') || text === 'mii') return 'mii';
  if (text.includes('gv')) return 'gv';
  if (text.includes('meta') || text === 'mi') return 'mi';
  return '';
}

function formatOocyteStageDisplay(source: string): string {
  const stage = oocyteStage(source);
  if (stage === 'mii') return 'Metaphase II (MII)';
  if (stage === 'mi') return 'Metaphase I (MI)';
  if (stage === 'gv') return 'Germinal Vesicle (GV)';
  return source.trim() || 'Unspecified';
}

async function enrichThawOutcome(sections: ReportSection[], patId: number, cycId: string): Promise<void> {
  const summary = sections.find((item) => item.name === 'Patient Summary')?.rows[0];
  if (!summary || patId <= 0) return;
  const totals = { thawed: 0, thawMii: 0, thawMi: 0, thawGv: 0, survived: 0, survMii: 0, survMi: 0, survGv: 0 };
  try {
    const located = await executeText<ReportRow>(
      `SELECT Source, ISNULL(PostThaw,0) AS PostThaw, ISNULL(ThawAction,0) AS ThawAction
       FROM CycOocytesLocation
       WHERE LTRIM(RTRIM(ISNULL(ThawCycleId,''))) = LTRIM(RTRIM(@CycID))
          OR (PatId = @PatID AND LTRIM(RTRIM(CycID)) = LTRIM(RTRIM(@CycID))
              AND (ISNULL(PostThaw,0) <> 0 OR ISNULL(ThawAction,0) <> 0))`,
      [{ name: '@CycID', value: cycId }, { name: '@PatID', value: patId }]
    );
    for (const row of located.recordset || []) {
      const post = countOf(row.PostThaw);
      const action = countOf(row.ThawAction);
      if (post === 0 && action === 0) continue;
      totals.thawed += 1;
      const stage = oocyteStage(row.Source);
      if (stage === 'mii') totals.thawMii += 1;
      else if (stage === 'mi') totals.thawMi += 1;
      else if (stage === 'gv') totals.thawGv += 1;
      if (post === 1) {
        totals.survived += 1;
        if (stage === 'mii') totals.survMii += 1;
        else if (stage === 'mi') totals.survMi += 1;
        else if (stage === 'gv') totals.survGv += 1;
      }
    }
    const icsi = await executeText<ReportRow>(
      `SELECT TOP 1 ISNULL(ICSIOIMetaII,0) AS AllotMII, ISNULL(ICSIOIMetaI,0) AS AllotMI, ISNULL(ICSIOIGV,0) AS AllotGV,
              ISNULL(ICSIFMetaIICleaved,0) AS CleaveMII, ISNULL(ICSIFMetaICleaved,0) AS CleaveMI, ISNULL(ICSIFGVCleaved,0) AS CleaveGV
       FROM ICSI WHERE PatID = @PatID AND LTRIM(RTRIM(CycID)) = LTRIM(RTRIM(@CycID))`,
      [{ name: '@PatID', value: patId }, { name: '@CycID', value: cycId }]
    );
    const row = icsi.recordset?.[0];
    if (row) {
      summary.AllotMII = countOf(row.AllotMII);
      summary.AllotMI = countOf(row.AllotMI);
      summary.AllotGV = countOf(row.AllotGV);
      summary.CleaveMII = countOf(row.CleaveMII);
      summary.CleaveMI = countOf(row.CleaveMI);
      summary.CleaveGV = countOf(row.CleaveGV);
    }
  } catch {
    return;
  }

  const cleaveMi = countOf(summary.CleaveMI);
  const totalTransferred = countOf(summary.IVFTransfer) + countOf(summary.ICSTransfer);
  const totalFrozen = countOf(summary.IVFFroze) + countOf(summary.ICSFroze);
  let transMii = 0;
  let transMi = 0;
  let freezeMii = 0;
  let freezeMi = 0;
  if (totalTransferred > 0 || totalFrozen > 0) {
    if (cleaveMi > 0) {
      transMi = Math.min(cleaveMi, totalTransferred > 0 ? 1 : 0);
      transMii = Math.max(0, totalTransferred - transMi);
      freezeMi = Math.min(cleaveMi, totalFrozen > 0 ? 1 : 0);
      freezeMii = Math.max(0, totalFrozen - freezeMi);
    } else {
      transMii = totalTransferred;
      freezeMii = totalFrozen;
    }
  }

  summary.ThawTotal = totals.thawed;
  summary.ThawMII = totals.thawMii;
  summary.ThawMI = totals.thawMi;
  summary.ThawGV = totals.thawGv;
  summary.SurvTotal = totals.survived;
  summary.SurvMII = totals.survMii;
  summary.SurvMI = totals.survMi;
  summary.SurvGV = totals.survGv > 0 ? totals.survGv : '';
  summary.TransMII = transMii;
  summary.TransMI = transMi;
  summary.TransGV = '';
  summary.FreezeMII = freezeMii;
  summary.FreezeMI = freezeMi;
  summary.FreezeGV = '';
  summary.BlastGenMII = 0;
  summary.BlastGenMI = 0;
  summary.BlastGenGV = '';
  summary.BlastFrzMII = 0;
  summary.BlastFrzMI = 0;
  summary.BlastFrzGV = '';
}

async function applyDonorOrRecipientGametes(sections: ReportSection[], patId: number, cycId: string, kind: 'OD' | 'OR'): Promise<void> {
  const summary = sections.find((item) => item.name === 'Patient Summary');
  if (!summary?.rows[0] || patId <= 0) return;

  if (kind === 'OD') {
    const ret = await tryText(
      `SELECT CycRUSelf, CycRUToRcpt, ISNULL(TotalEggCount,0) AS TotalEggCount,
              ISNULL(CycRFDLOvary,0) AS LOvary, ISNULL(CycRFDROvary,0) AS ROvary,
              ISNULL(CycRIVF,0) AS CycRIVF, ISNULL(CycRICSI,0) AS CycRICSI,
              ISNULL(CycRGift,0) AS CycRGift, ISNULL(CycRZift,0) AS CycRZift,
              ISNULL(CycRDamaged,0) AS CycRDamaged,
              ISNULL(DonorFreezeMII,0) AS DonorFreezeMII,
              ISNULL(DonorFreezeMI,0) AS DonorFreezeMI,
              ISNULL(DonorFreezeGV,0) AS DonorFreezeGV
       FROM CycRetrieval
       WHERE PatID = @PatID AND LTRIM(RTRIM(CycID)) = LTRIM(RTRIM(@CycID))`,
      [{ name: '@PatID', value: patId }, { name: '@CycID', value: cycId }]
    );
    let aspirated = 0;
    let fresh = 0;
    let freeze = 0;
    for (const r of ret) {
      const toRecipient = isTrue(r.CycRUToRcpt);
      const total = countOf(r.TotalEggCount) || countOf(r.LOvary) + countOf(r.ROvary);
      const frz = countOf(r.DonorFreezeMII) + countOf(r.DonorFreezeMI) + countOf(r.DonorFreezeGV);
      if (!toRecipient) aspirated += total;
      if (toRecipient) {
        fresh += countOf(r.CycRIVF) + countOf(r.CycRICSI) + countOf(r.CycRGift) + countOf(r.CycRZift) + countOf(r.CycRDamaged);
        freeze += frz;
      }
    }
    if (aspirated <= 0 && (fresh > 0 || freeze > 0)) aspirated = fresh + freeze;
    for (const r of summary.rows) {
      r.AspTotal = String(aspirated);
      r.FreshAllotted = String(fresh);
      r.OocytesFrozen = String(freeze);
    }
    return;
  }

  const ret = await tryText(
    `SELECT SUM(ISNULL(CycRIVF,0)) AS RIVF, SUM(ISNULL(CycRICSI,0)) AS RICSI,
            SUM(ISNULL(CycRIVF,0)+ISNULL(CycRICSI,0)+ISNULL(CycRGift,0)+ISNULL(CycRZift,0)+ISNULL(CycRDamaged,0)) AS Allotted
     FROM CycRetrieval
     WHERE CycRURcptPatID = @PatID AND LTRIM(RTRIM(ISNULL(RecptCycId,''))) = LTRIM(RTRIM(@CycID))`,
    [{ name: '@PatID', value: patId }, { name: '@CycID', value: cycId }]
  );
  const rivf = countOf(ret[0]?.RIVF);
  const ricsi = countOf(ret[0]?.RICSI);
  const allotted = countOf(ret[0]?.Allotted) || rivf + ricsi;
  for (const r of summary.rows) {
    r.AspTotal = String(allotted);
    if (rivf > 0) r.RIVF = rivf;
    if (ricsi > 0) r.RICSI = ricsi;
  }
}

function filterTransferredOnly(rows: ReportRow[]): ReportRow[] {
  if (!rows.length) return rows;
  const hasAction = rows.some((r) => r.ETEDAction != null || r.BTBDAction != null || r.Act != null);
  if (!hasAction) return rows;
  const filtered = rows.filter((r) => countOf(r.ETEDAction ?? r.BTBDAction ?? r.Act) === 1);
  if (filtered.length === 0 && rows.length <= 4) return rows;
  return filtered.length > 0 ? filtered : rows;
}

async function correctOrTransferCounts(sections: ReportSection[], patId: number, cycId: string): Promise<void> {
  const summary = sections.find((item) => item.name === 'Patient Summary');
  if (!summary?.rows.length || patId <= 0) return;

  const et = await tryText(
    `SELECT ISNULL(ETEDSource,'') AS Src FROM ETEmbryoDetailsGrid
     WHERE PatID = @PatID AND LTRIM(RTRIM(CycID)) = LTRIM(RTRIM(@CycID)) AND ISNULL(ETEDAction,0) = 1`,
    [{ name: '@PatID', value: patId }, { name: '@CycID', value: cycId }]
  );
  let etIvf = 0;
  let etIcsi = 0;
  for (const r of et) {
    if (gameteColumn(r.Src) === 1) etIcsi += 1;
    else etIvf += 1;
  }

  const bt = await tryText(
    `SELECT ISNULL(BTBDSource,'') AS Src FROM BTBlastocystDetailsGrid
     WHERE PatID = @PatID AND LTRIM(RTRIM(CycID)) = LTRIM(RTRIM(@CycID)) AND ISNULL(BTBDAction,0) = 1`,
    [{ name: '@PatID', value: patId }, { name: '@CycID', value: cycId }]
  );
  let btIvf = 0;
  let btIcsi = 0;
  for (const r of bt) {
    if (gameteColumn(r.Src) === 1) btIcsi += 1;
    else btIvf += 1;
  }

  for (const r of summary.rows) {
    r.IVFTransfer = etIvf;
    r.ICSTransfer = etIcsi;
    r.BTIVFTransfer = btIvf;
    r.BTICSTransfer = btIcsi;
  }
}

async function selectedCycleHasOocyteFreezing(patId: number, cycId: string): Promise<boolean> {
  if (patId <= 0 || !cycId) return false;
  const found = await tryText(
    `SELECT
        (SELECT COUNT(*) FROM CycOocytesLocation
         WHERE PatId = @PatID AND LTRIM(RTRIM(CycID)) = LTRIM(RTRIM(@CycID)))
      + ISNULL((SELECT TOP 1 ISNULL(DonorFreezeMII,0)+ISNULL(DonorFreezeMI,0)+ISNULL(DonorFreezeGV,0)
         FROM CycRetrieval WHERE PatID = @PatID AND LTRIM(RTRIM(CycID)) = LTRIM(RTRIM(@CycID))), 0)
      + ISNULL((SELECT SUM(ISNULL(DonorFreezeMII,0)+ISNULL(DonorFreezeMI,0)+ISNULL(DonorFreezeGV,0))
         FROM CycRetrieval WHERE CycRURcptPatID = @PatID
           AND LTRIM(RTRIM(ISNULL(RecptCycId,''))) = LTRIM(RTRIM(@CycID))
           AND ISNULL(CycRUToRcpt,0) = 1), 0) AS FreezeCount`,
    [{ name: '@PatID', value: patId }, { name: '@CycID', value: cycId }]
  );
  return countOf(found[0]?.FreezeCount) > 0;
}

async function resolveLinkedFreezeCycleKey(patId: number, cycId: string, patName: string): Promise<string> {
  if (patId <= 0 || !cycId) return cycId;
  const ownRows = await tryText(
    `SELECT COUNT(*) AS Cnt FROM CycOocytesLocation WHERE PatId = @PatID AND LTRIM(RTRIM(CycID)) = LTRIM(RTRIM(@CycID))`,
    [{ name: '@PatID', value: patId }, { name: '@CycID', value: cycId }]
  );
  if (countOf(ownRows[0]?.Cnt) > 0) return cycId;

  const donors = await tryText(
    `SELECT LTRIM(RTRIM(r.CycID)) AS DonorCyc
     FROM CycRetrieval r
     WHERE r.CycRURcptPatID = @PatID
       AND LTRIM(RTRIM(ISNULL(r.RecptCycId,''))) = LTRIM(RTRIM(@CycID))
       AND ISNULL(r.CycRUToRcpt,0) = 1
       AND ISNULL(r.DonorFreezeMII,0)+ISNULL(r.DonorFreezeMI,0)+ISNULL(r.DonorFreezeGV,0) > 0`,
    [{ name: '@PatID', value: patId }, { name: '@CycID', value: cycId }]
  );
  for (const donor of donors) {
    const donorCyc = rowVal(donor, 'DonorCyc');
    if (!donorCyc) continue;
    const loc = await tryText(
      `SELECT TOP 1 LTRIM(RTRIM(CycID)) AS CycID
       FROM CycOocytesLocation
       WHERE PatId = @PatID
         AND LTRIM(RTRIM(ISNULL(SourceDonorCycID,''))) = LTRIM(RTRIM(@DonorCyc))
         AND (ISNULL(Location,'') <> '' OR ISNULL(ProcDoneBy,'') LIKE 'ODFREEZE:%')
       ORDER BY CASE WHEN ISNULL(Location,'') <> '' THEN 0 ELSE 1 END, CycID`,
      [{ name: '@PatID', value: patId }, { name: '@DonorCyc', value: donorCyc }]
    );
    const freezeCyc = rowVal(loc[0] || {}, 'CycID');
    if (freezeCyc) return freezeCyc;
  }
  void patName;
  return cycId;
}

async function loadOocyteStrawCounts(legacyParam: string): Promise<ReportRow[]> {
  const sqlRows = await tryText(
    `;WITH raw AS (
       SELECT
         CASE
           WHEN CHARINDEX('ST-', ol.Location) > 0 THEN SUBSTRING(ol.Location, CHARINDEX('ST-', ol.Location) + 3, 20)
           WHEN ISNULL(ol.Location,'') = '' THEN ''
           ELSE RIGHT(ol.Location, 2)
         END AS straw,
         LTRIM(RTRIM(cc.CycID)) AS CycID,
         cc.CycODate,
         CASE ol.MediaUsed WHEN 1 THEN 'Kitazato' WHEN 2 THEN 'Origio' WHEN 3 THEN 'Cook' ELSE '' END AS MediaUsed,
         CASE
           WHEN ISNULL(ol.ProcDoneBy,'') LIKE 'ODFREEZE:%' THEN ol.ProcDoneBy
           WHEN ISNULL(ol.SourceDonorCycID,'') <> '' THEN 'ODFREEZE:' + LTRIM(RTRIM(ol.SourceDonorCycID))
           ELSE ISNULL(ol.ProcDoneBy,'')
         END AS ProcDoneBy,
         CASE ol.ProtocolUsed WHEN 1 THEN 'Slow Thaw' WHEN 2 THEN 'Rapid Thaw' WHEN 3 THEN 'Vitrification' ELSE '' END AS ProtocolUsed,
         CASE LOWER(ol.Source) WHEN 'gv' THEN 1 ELSE 0 END AS GV,
         CASE LOWER(ol.Source) WHEN 'metaphase ii' THEN 1 ELSE 0 END AS MII,
         CASE LOWER(ol.Source) WHEN 'metaphase i' THEN 1 ELSE 0 END AS MI
       FROM CycOocytesLocation ol
       INNER JOIN CycOutCome cc ON LTRIM(RTRIM(cc.CycID)) = LTRIM(RTRIM(ol.CycID)) AND cc.PatID = ol.PatId
       INNER JOIN PatientMaster p ON cc.PatID = p.PatID
       WHERE (cc.CycOType LIKE '%Frozen%Oocyte%' OR cc.CycOType = 'FrozenOocytes')
         AND CAST(cc.CycID AS varchar(250)) + '--' + CAST(p.PatName AS varchar(250)) = @PatID
         AND NOT (
           ISNULL(ol.Location,'') = ''
           AND ISNULL(ol.ProcDoneBy,'') LIKE 'ODFREEZE:%'
           AND EXISTS (
             SELECT 1 FROM CycOocytesLocation kept
             WHERE kept.PatId = ol.PatId
               AND LTRIM(RTRIM(kept.CycID)) = LTRIM(RTRIM(ol.CycID))
               AND ISNULL(kept.Location,'') <> ''
               AND (
                    (LTRIM(RTRIM(ISNULL(kept.SourceDonorCycID,''))) <> ''
                     AND LTRIM(RTRIM(ISNULL(kept.SourceDonorCycID,''))) = LTRIM(RTRIM(ISNULL(ol.SourceDonorCycID,''))))
                 OR (ISNULL(kept.ProcDoneBy,'') LIKE 'ODFREEZE:%' AND ISNULL(kept.ProcDoneBy,'') = ISNULL(ol.ProcDoneBy,''))
               )
           )
         )
     )
     SELECT straw, CycID, CycODate,
            MAX(MediaUsed) AS MediaUsed, MAX(ProcDoneBy) AS ProcDoneBy, MAX(ProtocolUsed) AS ProtocolUsed,
            SUM(GV) AS GV, SUM(MII) AS MII, SUM(MI) AS MI
     FROM raw
     GROUP BY straw, CycID, CycODate
     ORDER BY straw`,
    [{ name: '@PatID', value: legacyParam }]
  );
  if (sqlRows.length > 0) return sqlRows;
  return trySp('spRPTOcyteSTraw', '@PatID', [legacyParam]);
}

async function fillFrozenOocyteSections(summaryRows: ReportRow[], patId: number, cycId: string): Promise<{
  caption: string;
  gameteDist: ReportRow[];
  locations: ReportRow[];
}> {
  const locations: ReportRow[] = [];
  const gameteDist: ReportRow[] = [];
  if (!summaryRows.length) {
    return { caption: 'Self-Oocytes Retrieved', gameteDist, locations };
  }

  const row0 = summaryRows[0];
  const resolvedPatId = countOf(row0.PatID) || patId;
  const resolvedCycId = rowVal(row0, 'CycID') || cycId;

  const typeRows = await tryText(
    `SELECT TOP 1 CycOType FROM CycOutCome WHERE PatID = @PatID AND LTRIM(RTRIM(CycID)) = LTRIM(RTRIM(@CycID))`,
    [{ name: '@PatID', value: resolvedPatId }, { name: '@CycID', value: resolvedCycId }]
  );
  const cycleCode = resolveArtCycleCode(rowVal(typeRows[0] || {}, 'CycOType'));
  const donorScope = cycleCode === 'FrozenOocytes';
  const caption = donorScope ? 'Received from Donor' : 'Self-Oocytes Retrieved';

  if (donorScope) {
    const post = rowVal(row0, 'CycOPostTreat');
    const advice = rowVal(row0, 'CycOAdvice');
    const systemAdvice = /^Donor freeze from/i.test(advice);
    if (!post || !advice || systemAdvice) {
      let orCyc = (advice.match(/OR cycle\s+([A-Za-z0-9]+)/i)?.[1] || '').trim();
      if (!orCyc) {
        const linked = await tryText(
          `SELECT TOP 1 LTRIM(RTRIM(r.RecptCycId)) AS RecptCycId
           FROM CycOocytesLocation o
           INNER JOIN CycRetrieval r ON LTRIM(RTRIM(r.CycID)) = LTRIM(RTRIM(o.SourceDonorCycID))
            AND r.CycRURcptPatID = @PatID AND ISNULL(r.CycRUToRcpt,0) = 1
            AND LTRIM(RTRIM(ISNULL(r.RecptCycId,''))) <> ''
           WHERE o.PatId = @PatID AND LTRIM(RTRIM(o.CycID)) = LTRIM(RTRIM(@CycID))
             AND LTRIM(RTRIM(ISNULL(o.SourceDonorCycID,''))) <> ''`,
          [{ name: '@PatID', value: resolvedPatId }, { name: '@CycID', value: resolvedCycId }]
        );
        orCyc = rowVal(linked[0] || {}, 'RecptCycId');
      }
      if (orCyc && orCyc.toLowerCase() !== resolvedCycId.toLowerCase()) {
        const linkedOutcome = await tryText(
          `SELECT TOP 1 CycOPostTreat, CycOAdvice FROM CycOutCome
           WHERE PatID = @PatID AND LTRIM(RTRIM(CycID)) = LTRIM(RTRIM(@CycID))`,
          [{ name: '@PatID', value: resolvedPatId }, { name: '@CycID', value: orCyc }]
        );
        if (linkedOutcome[0]) {
          if (!post) row0.CycOPostTreat = cleanTreatmentHtml(linkedOutcome[0].CycOPostTreat);
          if (!advice || systemAdvice) row0.CycOAdvice = linkedOutcome[0].CycOAdvice;
        }
      }
    }
  }

  const selfRet = await tryText(
    `SELECT TOP 1 ISNULL(TotalEggCount,0) AS TotalEggCount,
            ISNULL(CycRIVF,0)+ISNULL(CycRICSI,0)+ISNULL(CycRGift,0)+ISNULL(CycRZift,0)+ISNULL(CycRDamaged,0) AS FreshAllotted
     FROM CycRetrieval
     WHERE PatID = @PatID AND LTRIM(RTRIM(CycID)) = LTRIM(RTRIM(@CycID)) AND ISNULL(CycRUToRcpt,0) = 0`,
    [{ name: '@PatID', value: resolvedPatId }, { name: '@CycID', value: resolvedCycId }]
  );
  const selfAsp = countOf(selfRet[0]?.TotalEggCount);
  const selfFresh = countOf(selfRet[0]?.FreshAllotted);

  const selfOoc = await tryText(
    `SELECT ISNULL(Source,'') AS Source, ISNULL(Location,'') AS Location, COUNT(*) AS StageCount
     FROM CycOocytesLocation
     WHERE PatId = @PatID AND LTRIM(RTRIM(CycID)) = LTRIM(RTRIM(@CycID))
       AND ISNULL(SourceDonorCycID,'') = ''
       AND ISNULL(ProcDoneBy,'') NOT LIKE 'ODFREEZE:%'
     GROUP BY ISNULL(Source,''), ISNULL(Location,'')
     ORDER BY ISNULL(Source,''), ISNULL(Location,'')`,
    [{ name: '@PatID', value: resolvedPatId }, { name: '@CycID', value: resolvedCycId }]
  );
  let selfMII = 0;
  let selfMI = 0;
  let selfGV = 0;
  for (const r of selfOoc) {
    const source = rowVal(r, 'Source');
    const location = rowVal(r, 'Location');
    const count = countOf(r.StageCount);
    const st = oocyteStage(source);
    if (st === 'mii') selfMII += count;
    else if (st === 'mi') selfMI += count;
    else if (st === 'gv') selfGV += count;
    const strawAt = location.toUpperCase().lastIndexOf('ST-');
    const straw = strawAt >= 0 ? location.slice(strawAt) : location || '-';
    if (!donorScope) {
      locations.push({
        Category: 'Self',
        Source: formatOocyteStageDisplay(source),
        Straw: straw,
        Location: location || 'Pending Storage Allocation',
        StageCount: count,
      });
    }
  }

  let donTotal = 0;
  let donMII = 0;
  let donMI = 0;
  let donGV = 0;
  let donAspirated = 0;
  let donFresh = 0;

  if (donorScope) {
    const linkDs = await tryText(
      `SELECT TOP 1
         CASE
           WHEN ISNULL(SourceDonorCycID,'') <> '' THEN LTRIM(RTRIM(SourceDonorCycID))
           WHEN ISNULL(ProcDoneBy,'') LIKE 'ODFREEZE:%' THEN LTRIM(RTRIM(SUBSTRING(ProcDoneBy, 10, 50)))
           ELSE ''
         END AS DonorCyc
       FROM CycOocytesLocation
       WHERE PatId = @PatID AND LTRIM(RTRIM(CycID)) = LTRIM(RTRIM(@CycID))
         AND (ISNULL(SourceDonorCycID,'') <> '' OR ISNULL(ProcDoneBy,'') LIKE 'ODFREEZE:%')
       ORDER BY CASE WHEN ISNULL(Location,'') <> '' THEN 0 ELSE 1 END`,
      [{ name: '@PatID', value: resolvedPatId }, { name: '@CycID', value: resolvedCycId }]
    );
    const linkedDonorCyc = rowVal(linkDs[0] || {}, 'DonorCyc');
    if (linkedDonorCyc) {
      const donRet = await tryText(
        `SELECT TOP 1
                (SELECT TOP 1 ISNULL(r0.TotalEggCount,0) FROM CycRetrieval r0
                 WHERE LTRIM(RTRIM(r0.CycID))=LTRIM(RTRIM(@DonorCyc)) AND ISNULL(r0.CycRUToRcpt,0)=0) AS Aspirated,
                SUM(ISNULL(r.CycRIVF,0)+ISNULL(r.CycRICSI,0)) AS Fresh,
                SUM(ISNULL(r.DonorFreezeMII,0)) AS MII,
                SUM(ISNULL(r.DonorFreezeMI,0)) AS MI,
                SUM(ISNULL(r.DonorFreezeGV,0)) AS GV
         FROM CycRetrieval r
         WHERE LTRIM(RTRIM(r.CycID))=LTRIM(RTRIM(@DonorCyc))
           AND ISNULL(r.CycRUToRcpt,0)=1
           AND r.CycRURcptPatID=@PatID`,
        [{ name: '@DonorCyc', value: linkedDonorCyc }, { name: '@PatID', value: resolvedPatId }]
      );
      if (donRet[0]) {
        donAspirated = countOf(donRet[0].Aspirated);
        donFresh = countOf(donRet[0].Fresh);
        donMII = countOf(donRet[0].MII);
        donMI = countOf(donRet[0].MI);
        donGV = countOf(donRet[0].GV);
        donTotal = donMII + donMI + donGV;
        if (donFresh <= 0) {
          const donAllFresh = await tryText(
            `SELECT SUM(ISNULL(CycRIVF,0)+ISNULL(CycRICSI,0)+ISNULL(CycRGift,0)+ISNULL(CycRZift,0)+ISNULL(CycRDamaged,0)) AS FreshAll
             FROM CycRetrieval
             WHERE LTRIM(RTRIM(CycID))=LTRIM(RTRIM(@DonorCyc)) AND ISNULL(CycRUToRcpt,0)=1`,
            [{ name: '@DonorCyc', value: linkedDonorCyc }]
          );
          if (donAllFresh[0]) donFresh = countOf(donAllFresh[0].FreshAll);
        }
      }
    }

    const donOoc = await tryText(
      `SELECT ISNULL(ol.Source,'') AS Source, ISNULL(ol.Location,'') AS Location, COUNT(*) AS StageCount
       FROM CycOocytesLocation ol
       WHERE ol.PatId = @PatID AND LTRIM(RTRIM(ol.CycID)) = LTRIM(RTRIM(@CycID))
         AND (ISNULL(ol.SourceDonorCycID,'') <> '' OR ol.ProcDoneBy LIKE 'ODFREEZE:%')
         AND ol.Location <> ''
       GROUP BY ISNULL(ol.Source,''), ISNULL(ol.Location,'')
       ORDER BY ISNULL(ol.Source,''), ISNULL(ol.Location,'')`,
      [{ name: '@PatID', value: resolvedPatId }, { name: '@CycID', value: resolvedCycId }]
    );
    let locDonMII = 0;
    let locDonMI = 0;
    let locDonGV = 0;
    for (const r of donOoc) {
      const source = rowVal(r, 'Source');
      const location = rowVal(r, 'Location');
      const count = countOf(r.StageCount);
      const st = oocyteStage(source);
      if (st === 'mii') locDonMII += count;
      else if (st === 'mi') locDonMI += count;
      else if (st === 'gv') locDonGV += count;
      locations.push({
        Category: 'Donor',
        Source: formatOocyteStageDisplay(source),
        Location: location || 'Pending Storage Allocation',
        StageCount: count,
      });
    }
    if (donTotal === 0) {
      donMII = locDonMII;
      donMI = locDonMI;
      donGV = locDonGV;
      donTotal = locDonMII + locDonMI + locDonGV;
    }
    if (donTotal === 0) {
      const ownFreeze = await tryText(
        `SELECT TOP 1 ISNULL(DonorFreezeMII,0) AS MII, ISNULL(DonorFreezeMI,0) AS MI, ISNULL(DonorFreezeGV,0) AS GV,
                ISNULL(TotalEggCount,0) AS TotalEgg
         FROM CycRetrieval WHERE PatID=@PatID AND LTRIM(RTRIM(CycID))=LTRIM(RTRIM(@CycID))`,
        [{ name: '@PatID', value: resolvedPatId }, { name: '@CycID', value: resolvedCycId }]
      );
      if (ownFreeze[0]) {
        donMII = countOf(ownFreeze[0].MII);
        donMI = countOf(ownFreeze[0].MI);
        donGV = countOf(ownFreeze[0].GV);
        donTotal = donMII + donMI + donGV || countOf(ownFreeze[0].TotalEgg);
      }
    }
  }

  let selfFrozen = selfMII + selfMI + selfGV;
  if (!donorScope && selfFrozen === 0 && selfAsp > 0) {
    selfFrozen = selfFresh > 0 && selfAsp >= selfFresh ? selfAsp - selfFresh : selfAsp;
  }
  if (donorScope && donAspirated <= 0) {
    donAspirated = donFresh + donTotal;
  }

  const showAsp = donorScope ? donAspirated : selfAsp;
  const showFresh = donorScope ? donFresh : selfFresh;
  const showMii = donorScope ? donMII : selfMII;
  const showMi = donorScope ? donMI : selfMI;
  const showGv = donorScope ? donGV : selfGV;
  let showFrozen = donorScope ? donTotal : selfFrozen;
  if (!donorScope && showAsp > 0 && showFresh > 0 && showAsp >= showFresh) {
    const byDiff = showAsp - showFresh;
    if (byDiff > 0 && (showFrozen <= 0 || showFrozen === showAsp)) showFrozen = byDiff;
  }

  let freshMii = 0;
  let freshMi = 0;
  let freshGv = 0;
  if (showFresh > 0 && resolvedPatId > 0) {
    const fMat = await tryText(
      `SELECT
          ISNULL((SELECT TOP 1 ISNULL(ICSIOIMetaII,0) FROM ICSI WHERE PatID=@PatID AND LTRIM(RTRIM(CycID))=LTRIM(RTRIM(@CycID))),0)
          + ISNULL((SELECT TOP 1 ISNULL(IVFOIMetaII,0) FROM IVF WHERE PatID=@PatID AND LTRIM(RTRIM(CycID))=LTRIM(RTRIM(@CycID))),0) AS MII,
          ISNULL((SELECT TOP 1 ISNULL(ICSIOIMetaI,0) FROM ICSI WHERE PatID=@PatID AND LTRIM(RTRIM(CycID))=LTRIM(RTRIM(@CycID))),0)
          + ISNULL((SELECT TOP 1 ISNULL(IVFOIMetaI,0) FROM IVF WHERE PatID=@PatID AND LTRIM(RTRIM(CycID))=LTRIM(RTRIM(@CycID))),0) AS MI,
          ISNULL((SELECT TOP 1 ISNULL(ICSIOIGV,0) FROM ICSI WHERE PatID=@PatID AND LTRIM(RTRIM(CycID))=LTRIM(RTRIM(@CycID))),0)
          + ISNULL((SELECT TOP 1 ISNULL(IVFOIGV,0) FROM IVF WHERE PatID=@PatID AND LTRIM(RTRIM(CycID))=LTRIM(RTRIM(@CycID))),0) AS GV`,
      [{ name: '@PatID', value: resolvedPatId }, { name: '@CycID', value: resolvedCycId }]
    );
    if (fMat[0]) {
      freshMii = countOf(fMat[0].MII);
      freshMi = countOf(fMat[0].MI);
      freshGv = countOf(fMat[0].GV);
    }
  }
  const hasFreshBreakup = freshMii + freshMi + freshGv > 0;

  gameteDist.push(
    { Stage: 'Oocytes Aspirated', TotalCount: String(showAsp) },
    { Stage: 'Fresh Oocytes Allotted', TotalCount: String(showFresh) },
    { Stage: '    Metaphase II', TotalCount: hasFreshBreakup ? String(freshMii) : donorScope ? '0' : '-' },
    { Stage: '    Metaphase I', TotalCount: hasFreshBreakup ? String(freshMi) : donorScope ? '0' : '-' },
    { Stage: '    Germinal Vesicle', TotalCount: hasFreshBreakup ? String(freshGv) : donorScope ? '0' : '-' },
    { Stage: 'Total Oocytes Frozen', TotalCount: String(showFrozen) },
    { Stage: '    Metaphase II', TotalCount: String(showMii) },
    { Stage: '    Metaphase I', TotalCount: String(showMi) },
    { Stage: '    Germinal Vesicle', TotalCount: String(showGv) }
  );

  for (const r of summaryRows) {
    r.AspTotal = showAsp;
    r.FreshTotal = showFresh;
    r.FrzTotal = showFrozen;
    r.FrzMII = showMii;
    r.FrzMI = showMi;
    r.FrzGV = showGv;
    r.SelfMII = showMii;
    r.SelfMI = showMi;
    r.SelfGV = showGv;
    r.SelfTotal = showFrozen;
    r.FreezeCaption = caption;
  }

  return { caption, gameteDist, locations };
}

async function detectArtCycle(cycleId: string, patName = ''): Promise<{ type: ArtCycleTypeIndex; code: string }> {
  const cleanCycId = cycleId.includes('--') ? cycleId.split('--')[0].trim() : cycleId.trim();

  try {
    const outcomeResult = await executeText<{ CycOType?: string }>(
      `SELECT TOP 1 CycOType FROM CycOutCome WHERE LTRIM(RTRIM(CycID)) = @cycId`,
      [{ name: '@cycId', value: cleanCycId }]
    );
    const cycOType = outcomeResult.recordset?.[0]?.CycOType;
    if (cycOType && String(cycOType).trim()) {
      const code = resolveArtCycleCode(String(cycOType));
      return { type: typeFromArtCode(code), code };
    }
  } catch (err) {
    console.error('Error querying CycOutCome directly:', err);
  }

  const legacyParam = cycleId.includes('--') ? cycleId : `${cleanCycId}--${patName || 'Patient'}`;
  const rows = await trySp('spReportCycle', '@PatID', [legacyParam]);
  const first = rows[0];
  if (first) {
    const parsed = Number(Object.values(first)[0]);
    if (!Number.isNaN(parsed)) {
      const type = clampArtType(parsed);
      return { type, code: ART_CODE_BY_TYPE[type] };
    }
  }
  return { type: 0, code: 'Fresh' };
}

function section(name: string, rows: ReportRow[]): ReportSection[] {
  return rows.length ? [{ name, rows }] : [];
}

function isMissingHormone(value: unknown): boolean {
  if (value == null) return true;
  const text = String(value).trim();
  if (!text) return true;
  const amount = Number(text);
  return !Number.isNaN(amount) && amount === 0;
}

function parseSummaryDate(value: unknown): Date | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
  const text = String(value ?? '').trim();
  if (!text) return null;
  const exact = text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (exact) {
    const day = Number(exact[1]);
    const month = Number(exact[2]);
    const year = Number(exact[3]);
    const date = new Date(year, month - 1, day);
    if (!Number.isNaN(date.getTime())) return date;
  }
  const iso = new Date(text);
  return Number.isNaN(iso.getTime()) ? null : iso;
}

async function enrichArtCycleHormones(sections: ReportSection[], cycId: string) {
  const summary = sections.find((item) =>
    ['Patient Summary', 'FET Summary', 'Embryo Summary', 'Oocyte Summary'].includes(item.name)
  );
  const row = summary?.rows[0];
  if (!row) return;

  const patId = countOf(row.PatID) || (await patientIdForCycle(cycId));
  if (!patId) return;

  const bands = [
    {
      label: 'Pink',
      colors: ['Pink', '#f8bbd0', '#ffc0cb'],
      dateCol: 'pinkdate',
      valueCol: 'pinkE2',
      thirdCol: 'pinkLH',
      dbValue: 'CycMCRDFE2',
      dbThird: 'CycMCRDFLH',
    },
    {
      label: 'Yellow',
      colors: ['Yellow', '#ffeb3b', '#ffff00'],
      dateCol: 'yellodate',
      valueCol: 'yellowE2',
      thirdCol: 'yellowProlactin',
      dbValue: 'CycMCRDFE2',
      dbThird: 'CycMCRDFProl',
    },
    {
      label: 'Green',
      colors: ['Green', '#81c784', '#008000', 'Violet', '#ce93d8'],
      dateCol: 'Greendate',
      valueCol: 'GreenE2',
      thirdCol: 'GreenProlactin',
      dbValue: 'CycMCRDFE2',
      dbThird: 'CycMCRDFProg',
    },
    {
      label: 'Conversion',
      colors: ['Violet', '#ce93d8'],
      dateCol: 'ConversionDate',
      valueCol: 'ConversionE2',
      thirdCol: 'ConversionProg',
      dbValue: 'CycMCRDFE2',
      dbThird: 'CycMCRDFProg',
    },
  ];

  for (const band of bands) {
    row[band.dateCol] = null;
    row[band.valueCol] = null;
    row[band.thirdCol] = null;
    const inList = band.colors.map((color) => `'${color.replace(/'/g, "''")}'`).join(',');
    try {
      const found = await executeText<ReportRow>(
        `SELECT TOP 1 CycMCRDDate, CycMCRDFE2, CycMCRDFLH, CycMCRDFProl, CycMCRDFProg
         FROM CycMonitoringChartRemDay
         WHERE PatID = @PatID AND LTRIM(RTRIM(CycID)) = LTRIM(RTRIM(@CycID))
           AND CycMCRDColor IN (${inList})
         ORDER BY CASE WHEN ISNULL(CycMCRDFE2,0) <> 0 OR ISNULL(CycMCRDFLH,0) <> 0
                         OR ISNULL(CycMCRDFProl,0) <> 0 OR ISNULL(CycMCRDFProg,0) <> 0 THEN 0 ELSE 1 END,
                  CycMCRDDate DESC`,
        [
          { name: '@PatID', value: patId },
          { name: '@CycID', value: cycId },
        ]
      );
      const src = found.recordset?.[0];
      if (!src) continue;
      const hasAny =
        !isMissingHormone(src.CycMCRDFE2) ||
        !isMissingHormone(src.CycMCRDFLH) ||
        !isMissingHormone(src.CycMCRDFProl) ||
        !isMissingHormone(src.CycMCRDFProg);
      if (!hasAny && band.label !== 'Pink') continue;
      if (src.CycMCRDDate != null) row[band.dateCol] = src.CycMCRDDate;
      if (!isMissingHormone(src[band.dbValue])) row[band.valueCol] = src[band.dbValue];
      if (!isMissingHormone(src[band.dbThird])) row[band.thirdCol] = src[band.dbThird];
      if (band.label === 'Green' && isMissingHormone(row[band.valueCol]) && !isMissingHormone(src.CycMCRDFLH)) {
        row[band.valueCol] = src.CycMCRDFLH;
      }
    } catch {
      // Leave this band blank rather than showing another cycle.
    }
  }

  if (!row.ConversionDate && row.Greendate) {
    row.ConversionDate = row.Greendate;
    row.ConversionE2 = row.GreenE2;
    row.ConversionProg = row.GreenProlactin;
  }

  if (!parseSummaryDate(row.ETDate)) {
    const etGrid = await tryText(
      `SELECT MAX(ETEDDateOfCreation) AS ETDate
       FROM ETEmbryoDetailsGrid
       WHERE PatID = @PatID AND LTRIM(RTRIM(CycID)) = LTRIM(RTRIM(@CycID)) AND ISNULL(ETEDAction, 0) = 1`,
      [{ name: '@PatID', value: patId }, { name: '@CycID', value: cycId }]
    );
    if (etGrid[0]?.ETDate) row.ETDate = etGrid[0].ETDate;
  }
  if (!parseSummaryDate(row.BTDate)) {
    const btGrid = await tryText(
      `SELECT MAX(BTBDDateOfCreation) AS BTDate
       FROM BTBlastocystDetailsGrid
       WHERE PatID = @PatID AND LTRIM(RTRIM(CycID)) = LTRIM(RTRIM(@CycID)) AND ISNULL(BTBDAction, 0) = 1`,
      [{ name: '@PatID', value: patId }, { name: '@CycID', value: cycId }]
    );
    if (btGrid[0]?.BTDate) row.BTDate = btGrid[0].BTDate;
  }

  await enrichOpuDayProg(row, patId, cycId);
  row.ETProg = null;
  row.BTProg = null;
  await enrichTransferDayProg(row, patId, cycId, 'ETDate', 'ETProg');
  await enrichTransferDayProg(row, patId, cycId, 'BTDate', 'BTProg');
}

async function enrichOpuDayProg(row: ReportRow, patId: number, cycId: string) {
  row.OPUDate = null;
  row.OPUE2 = null;
  row.OPUProg = null;
  const opuDoneOn = parseSummaryDate(row.OPUDoneOn);
  try {
    const params: Array<{ name: string; value: unknown }> = [
      { name: '@PatID', value: patId },
      { name: '@CycID', value: cycId },
    ];
    let sql: string;
    if (opuDoneOn) {
      params.push({ name: '@OpuDate', value: opuDoneOn });
      sql = `SELECT TOP 1 CycMCRDDate, CycMCRDFE2, CycMCRDFProg
             FROM CycMonitoringChartRemDay
             WHERE PatID = @PatID AND LTRIM(RTRIM(CycID)) = LTRIM(RTRIM(@CycID))
               AND (CycMCRDOvum = 1 OR CycMCRDColor IN ('Red', '#ef5350') OR CAST(CycMCRDDate AS DATE) = CAST(@OpuDate AS DATE))
             ORDER BY CASE WHEN ISNULL(CycMCRDFProg, 0) <> 0 THEN 0 ELSE 1 END,
                      CASE WHEN CAST(CycMCRDDate AS DATE) = CAST(@OpuDate AS DATE) THEN 0 ELSE 1 END,
                      CycMCRDDate DESC`;
    } else {
      sql = `SELECT TOP 1 CycMCRDDate, CycMCRDFE2, CycMCRDFProg
             FROM CycMonitoringChartRemDay
             WHERE PatID = @PatID AND LTRIM(RTRIM(CycID)) = LTRIM(RTRIM(@CycID))
               AND (CycMCRDOvum = 1 OR CycMCRDColor IN ('Red', '#ef5350'))
             ORDER BY CASE WHEN ISNULL(CycMCRDFProg, 0) <> 0 THEN 0 ELSE 1 END,
                      CycMCRDDate DESC`;
    }
    const found = await executeText<ReportRow>(sql, params);
    const src = found.recordset?.[0];
    if (src) {
      if (opuDoneOn) row.OPUDate = opuDoneOn;
      else if (src.CycMCRDDate != null) row.OPUDate = src.CycMCRDDate;
      if (!isMissingHormone(src.CycMCRDFE2)) row.OPUE2 = src.CycMCRDFE2;
      if (!isMissingHormone(src.CycMCRDFProg)) row.OPUProg = src.CycMCRDFProg;
    } else if (opuDoneOn) {
      row.OPUDate = opuDoneOn;
    }
  } catch {
    if (opuDoneOn) row.OPUDate = opuDoneOn;
  }
}

async function enrichTransferDayProg(
  row: ReportRow,
  patId: number,
  cycId: string,
  dateCol: string,
  progCol: string
) {
  if (!isMissingHormone(row[progCol])) return;
  const transferDay = parseSummaryDate(row[dateCol]);
  if (!transferDay) return;
  try {
    const found = await executeText<{ CycMCRDFProg: unknown }>(
      `SELECT TOP 1 CycMCRDFProg
       FROM CycMonitoringChartRemDay
       WHERE PatID = @PatID AND LTRIM(RTRIM(CycID)) = LTRIM(RTRIM(@CycID))
         AND CAST(CycMCRDDate AS DATE) = @TransferDay
         AND CycMCRDFProg IS NOT NULL
       ORDER BY CycMCRDDate DESC`,
      [
        { name: '@PatID', value: patId },
        { name: '@CycID', value: cycId },
        { name: '@TransferDay', value: transferDay },
      ]
    );
    const prog = found.recordset?.[0]?.CycMCRDFProg;
    if (!isMissingHormone(prog)) row[progCol] = prog;
  } catch {
    // Transfer-day progesterone is optional.
  }
}

function checkedFlag(value: unknown): boolean {
  const text = String(value ?? '').trim().toLowerCase();
  return text === '1' || text === 'true';
}

async function enrichArtCatheters(sections: ReportSection[], cycId: string) {
  const summary = sections.find((item) =>
    ['Patient Summary', 'FET Summary', 'Embryo Summary', 'Oocyte Summary'].includes(item.name)
  );
  const row = summary?.rows[0];
  if (!row) return;

  const patId = Number(row.PatID || row.Pat || 0) || (await patientIdForCycle(cycId));
  if (!patId) return;

  async function catheter(source: 'ET' | 'BT'): Promise<string> {
    const sql =
      source === 'BT'
        ? `SELECT TOP 1 ISNULL(x.BTTNCCCD, 0) AS CCD, ISNULL(x.BTTNCLaboTech, 0) AS LaboTech,
              ISNULL(x.BTTNCSoftPass, 0) AS SoftPass, ISNULL(x.BTTNCCook, 0) AS Cook, m.CommName
           FROM BTTransferNote x
           LEFT JOIN CommonMaster m ON m.CatID = 9 AND m.CommID = x.BTTNCatheterId
           WHERE x.PatID = @PatID AND LTRIM(RTRIM(x.CycID)) = LTRIM(RTRIM(@CycID))
           ORDER BY x.BTTNID DESC`
        : `SELECT TOP 1 ISNULL(x.ETTNCCCD, 0) AS CCD, ISNULL(x.ETTNCLaboTech, 0) AS LaboTech,
              ISNULL(x.ETTNCSoftPass, 0) AS SoftPass, ISNULL(x.ETTNCCook, 0) AS Cook, m.CommName
           FROM ETTransferNote x
           LEFT JOIN CommonMaster m ON m.CatID = 9 AND m.CommID = x.ETTNCatheterId
           WHERE x.PatID = @PatID AND LTRIM(RTRIM(x.CycID)) = LTRIM(RTRIM(@CycID))
           ORDER BY x.ETTNID DESC`;
    const found = await tryText(sql, [
      { name: '@PatID', value: patId },
      { name: '@CycID', value: cycId },
    ]);
    const src = found[0];
    if (!src) return '';
    const master = String(src.CommName ?? '').trim();
    if (master) return master;
    return [
      checkedFlag(src.CCD) ? 'CCD' : '',
      checkedFlag(src.LaboTech) ? 'Labotect' : '',
      checkedFlag(src.SoftPass) ? 'Soft Pass' : '',
      checkedFlag(src.Cook) ? 'Cook' : '',
    ]
      .filter(Boolean)
      .join(', ');
  }

  row.ETCatheter = await catheter('ET');
  row.BTCatheter = await catheter('BT');
}

export async function loadArtCycleSummary(
  cycleId: string,
  overrideType?: number,
  patName = ''
): Promise<ArtCycleSummaryResult> {
  const cleanCycId = cycleId.includes('--') ? cycleId.split('--')[0].trim() : cycleId.trim();

  let resolvedPatName = patName.trim();
  if (!resolvedPatName && cycleId.includes('--')) {
    resolvedPatName = cycleId.split('--')[1].trim();
  }
  if (!resolvedPatName && isDbConfigured()) {
    const patRows = await tryText(
      `SELECT TOP 1 P.PatName FROM PatientMaster P
       INNER JOIN CycOutCome C ON P.PatID = C.PatID
       WHERE LTRIM(RTRIM(C.CycID)) = @cycId`,
      [{ name: '@cycId', value: cleanCycId }]
    );
    if (patRows[0]?.PatName) resolvedPatName = String(patRows[0].PatName).trim();
  }

  const legacyParam = `${cleanCycId}--${resolvedPatName || 'Patient'}`;
  const detected = await detectArtCycle(cleanCycId, resolvedPatName);
  const type =
    overrideType !== undefined && overrideType >= 0 ? clampArtType(overrideType) : detected.type;
  const cycleCode = overrideType !== undefined && overrideType >= 0 ? ART_CODE_BY_TYPE[type] : detected.code;
  let sheet = artSheetCopy(cycleCode);

  const typeLabel = ART_CYCLE_TYPES[type];
  let sections: ReportSection[] = [];
  const patId = isDbConfigured() ? await patientIdForCycle(cleanCycId) : 0;

  if (type === 0) {
    sections = [
      ...section('Patient Summary', await trySp('spRptPatSummary', '@PatID,@Flag', [legacyParam, 0])),
      ...section('ET Transfer', await trySp('spRptETCeller', '@PatID', [legacyParam])),
      ...section('BT Transfer', await trySp('spRptETCeller', '@PatID,@flag', [legacyParam, 'BioTransfer'])),
      ...section('ET Frozen', await trySp('spRptETCeller', '@PatID,@flag', [legacyParam, 'ETFrozen'])),
      ...section('BT Frozen', await trySp('spRptETCeller', '@PatID,@flag', [legacyParam, 'BTFrozen'])),
    ];
  } else if (type === 1) {
    sections = [
      ...section('FET Summary', await trySp('spRptPatSummary2', '@PatID,@Flag', [legacyParam, 1])),
      ...section('Patient Transfer', await trySp('spRptPatCeller', '@PatID', [legacyParam])),
      ...section('BT Transfer', await trySp('spRptPatCeller', '@PatID,@flag', [legacyParam, 'BTTransfer'])),
    ];
  } else if (type === 2) {
    const freezeCyc = patId > 0 ? await resolveLinkedFreezeCycleKey(patId, cleanCycId, resolvedPatName) : cleanCycId;
    const freezeParam = `${freezeCyc}--${resolvedPatName || 'Patient'}`;
    const oocSummary = await trySp('spRptOcyteSummary2', '@PatID,@Flag', [freezeParam, 1]);
    const straws = await loadOocyteStrawCounts(freezeParam);
    const oocWord = isDbConfigured() ? await fillFrozenOocyteSections(oocSummary, patId, freezeCyc) : null;
    if (oocWord) {
      const isDonor = oocWord.caption === 'Received from Donor';
      sheet = {
        sheetTitle: isDonor ? 'ART CYCLE SUMMARY - Frozen Oocyte Donor' : 'ART CYCLE SUMMARY - Frozen Oocyte Self',
        sheetSubtitle: isDonor ? 'Frozen Oocyte Donor' : 'Frozen Oocyte Self',
      };
    }
    sections = [
      ...section('Oocyte Summary', oocSummary),
      ...section('Oocyte Straw', straws),
      ...(oocWord ? section('Oocyte Gamete', oocWord.gameteDist) : []),
      ...(oocWord ? section('Oocyte Locations', oocWord.locations) : []),
    ];
  } else if (type === 3) {
    sections = [
      ...section('Patient Summary', await trySp('spRptPatSummary', '@PatID,@Flag', [legacyParam, 0])),
      ...section('ET Transfer', await trySp('spRptETCeller', '@PatID', [legacyParam])),
      ...section('BT Transfer', await trySp('spRptETCeller', '@PatID,@flag', [legacyParam, 'BioTransfer'])),
      ...section('ET Frozen', await trySp('spRptETCeller', '@PatID,@flag', [legacyParam, 'ETFrozen'])),
      ...section('BT Frozen', await trySp('spRptETCeller', '@PatID,@flag', [legacyParam, 'BTFrozen'])),
    ];
  } else if (type === 4) {
    let etCeller = normalizeErSourceLabels(await trySp('spETBTCeller', '@PatID', [legacyParam]));
    let btCeller = normalizeErSourceLabels(await trySp('spETBTCeller', '@PatID,@flag', [legacyParam, 'BTTransfer']));
    let etFrozen = normalizeErSourceLabels(await trySp('spRptETCeller', '@PatID,@flag', [legacyParam, 'ETFrozen']));
    let btFrozen = normalizeErSourceLabels(await trySp('spRptETCeller', '@PatID,@flag', [legacyParam, 'BTFrozen']));
    if (isDbConfigured() && patId > 0) {
      if (!etCeller.length) etCeller = await buildErCellerFallback(patId, cleanCycId, false, false);
      if (!btCeller.length) btCeller = await buildErCellerFallback(patId, cleanCycId, true, false);
      if (!etFrozen.length) etFrozen = await buildErCellerFallback(patId, cleanCycId, false, true);
      if (!btFrozen.length) btFrozen = await buildErCellerFallback(patId, cleanCycId, true, true);
    }
    sections = [
      ...section('Embryo Summary', await trySp('spRptERSummary', '@PatID,@Flag', [legacyParam, 1])),
      ...section('ET Celler', etCeller),
      ...section('BT Celler', btCeller),
      ...section('ET Frozen', etFrozen),
      ...section('BT Frozen', btFrozen),
    ];
  } else if (type === 5) {
    sections = [
      ...section('Patient Summary', await trySp('spRptPatSummary', '@PatID,@Flag', [legacyParam, 0])),
      ...section('ET Transfer', await trySp('spRptETCeller', '@PatID', [legacyParam])),
      ...section('BT Transfer', await trySp('spRptETCeller', '@PatID,@flag', [legacyParam, 'BioTransfer'])),
      ...section('ET Frozen', await trySp('spRptETCeller', '@PatID,@flag', [legacyParam, 'ETFrozen'])),
      ...section('BT Frozen', await trySp('spRptETCeller', '@PatID,@flag', [legacyParam, 'BTFrozen'])),
    ];
  } else if (type === 6) {
    const etTransfer = filterTransferredOnly(await trySp('spRptETCeller', '@PatID', [legacyParam]));
    const btTransfer = filterTransferredOnly(await trySp('spRptETCeller', '@PatID,@flag', [legacyParam, 'BioTransfer']));
    sections = [
      ...section('Patient Summary', await trySp('spRptPatSummary', '@PatID,@Flag', [legacyParam, 1])),
      ...section('ET Transfer', etTransfer),
      ...section('BT Transfer', btTransfer),
      ...section('ET Frozen', await trySp('spRptETCeller', '@PatID,@flag', [legacyParam, 'ETFrozen'])),
      ...section('BT Frozen', await trySp('spRptETCeller', '@PatID,@flag', [legacyParam, 'BTFrozen'])),
    ];
  }

  let hasOocyteFreezing = type === 2 && sections.some((s) => s.name === 'Oocyte Straw' || s.name === 'Oocyte Locations');

  if (sections.length && isDbConfigured()) {
    cleanSummaryRows(sections);
    await enrichSummaryDatesFromMonitoring(sections, cleanCycId);
    await enrichArtCycleHormones(sections, cleanCycId);
    await enrichArtCatheters(sections, cleanCycId);

    if (type === 0 || type === 5) {
      await enrichAspiratedTotal(sections, cleanCycId);
    }
    if (type === 5) {
      await applyDonorOrRecipientGametes(sections, patId, cleanCycId, 'OD');
    }
    if (type === 6) {
      await applyDonorOrRecipientGametes(sections, patId, cleanCycId, 'OR');
      await correctOrTransferCounts(sections, patId, cleanCycId);
    }
    if (type === 1) {
      sections.push(...section('Thaw Outcome', await loadFetThawOutcome(patId, cleanCycId)));
      applyEmbryoOrigin(sections, await resolveEmbryoOrigin(patId, cleanCycId));
    }
    if (type === 3) {
      await enrichThawOutcome(sections, patId, cleanCycId);
    }
    if (type === 4) {
      sections.push(...section('ER Gamete', await loadErGamete(patId, cleanCycId)));
      sections.push(...section('ER Donor Semen', await loadErDonorSemen(patId, cleanCycId)));
      applyEmbryoOrigin(sections, await resolveEmbryoOrigin(patId, cleanCycId));
    }
    if (type === 0 || type === 1 || type === 4) {
      const refrozen = await loadRefrozenLocations(patId, cleanCycId);
      sections.push(...section('Refrozen Locations', refrozen));
    }

    if (type !== 2 && patId > 0) {
      hasOocyteFreezing = await selectedCycleHasOocyteFreezing(patId, cleanCycId);
      if (hasOocyteFreezing) {
        const freezeCyc = await resolveLinkedFreezeCycleKey(patId, cleanCycId, resolvedPatName);
        const freezeParam = `${freezeCyc}--${resolvedPatName || 'Patient'}`;
        const oocSummary = await trySp('spRptOcyteSummary2', '@PatID,@Flag', [freezeParam, 1]);
        const oocStraws = await loadOocyteStrawCounts(freezeParam);
        const oocWord = await fillFrozenOocyteSections(oocSummary, patId, freezeCyc);
        sections.push(...section('Oocyte Summary', oocSummary));
        sections.push(...section('Oocyte Straw', oocStraws));
        sections.push(...section('Oocyte Gamete', oocWord.gameteDist));
        sections.push(...section('Oocyte Locations', oocWord.locations));
      }
    }
  }

  const hasEmbryoFreezing =
    type !== 5 &&
    type !== 2 &&
    (sections.some((s) => s.name === 'ET Frozen' && s.rows.length > 0) ||
      sections.some((s) => s.name === 'BT Frozen' && s.rows.length > 0) ||
      sections.some((s) => s.name === 'Refrozen Locations' && s.rows.length > 0));

  if (!sections.length && !isDbConfigured()) {
    sections = [
      {
        name: type === 1 ? 'FET Summary' : type === 2 ? 'Oocyte Summary' : type === 4 ? 'Embryo Summary' : 'Patient Summary',
        rows: [
          {
            PatName: resolvedPatName || 'Farah Mohammed Khan',
            PatRefNo: 'PT-004',
            PatAge: 37,
            PatHusbName: 'Mohammed Shaikh',
            PatHusbAge: 40,
            CycID: cleanCycId,
            CycODate: '08/09/2026',
            DocName: 'Dr. Sachin Kadam',
          },
        ],
      },
      {
        name: type === 2 ? 'Oocyte Straw' : type === 1 ? 'Patient Transfer' : 'ET Transfer',
        rows: [
          {
            StrawNo: 'ST-01',
            Location: 'Tank 1 / C-9',
            Grade: 'Grade A',
            Count: 4,
            Stage: 'Blastocyst (Day 5)',
          },
        ],
      },
    ];
  }

  return {
    cycleId: cleanCycId,
    type,
    typeLabel,
    title: artTitle(type),
    sheetTitle: sheet.sheetTitle,
    sheetSubtitle: sheet.sheetSubtitle,
    hasEmbryoFreezing,
    hasOocyteFreezing,
    sections,
  };
}
