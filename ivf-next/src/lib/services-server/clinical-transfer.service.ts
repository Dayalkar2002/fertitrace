import { isDbConfigured } from '@/lib/db/pool';
import { executeText, buildParams, executeDRL, executeDML } from '@/lib/db/spExecutor';
import { rowVal, rowNum, formatSmartDate } from '@/lib/db/row';
import { getClinicalCycleDates, getClinicalDoctors } from './clinical-cycle.service';

export type TransferModuleKind = 'et' | 'bt';

const DEFAULT_PROCEDURES = [
  'OPU+ET',
  'FET',
  'Frozen Oocyte from Cycle (FZO)',
  'THO+ET',
  'ER+ET',
  'OD +OPU',
  'OR+ET',
  'OD',
  'OP+ET',
];

const SEMEN_LOC_RE =
  /^CC-[A-Za-z]{1,2}[0-9]{1,2}\/C-[0-9]{1,2}\/CH-[A-Za-z]{1,2}\/CV-[A-Za-z]{1}[0-9]{1,2}-[A-Za-z]{1,2}$/;
const EMBRYO_LOC_RE =
  /^CC-[A-Za-z]{1,2}[0-9]{1,2}\/C-[0-9]{1,2}\/GO-[A-Za-z]{1,2}\/VE-[A-Za-z]{1,2}\/VI-[A-Za-z]{1,2}\/ST-[A-Za-z]{1,2}$/;

function parseUtcDate(value: unknown): Date {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));
  }
  const str = String(value || '').trim();
  const isoMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    return new Date(Date.UTC(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3])));
  }
  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    return new Date(Date.UTC(parsed.getFullYear(), parsed.getMonth(), parsed.getDate()));
  }
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

function combineDateAndTime(dateVal: unknown, hourStr: unknown, minuteStr: unknown, amPmStr: unknown): Date {
  const base = parseUtcDate(dateVal);
  const hourNum = Number(hourStr);
  const minNum = Number(minuteStr);
  const amPm = String(amPmStr || '').trim().toUpperCase();
  if (!Number.isFinite(hourNum) || hourNum < 1 || hourNum > 12) {
    return base;
  }
  let hour24 = hourNum % 12;
  if (amPm === 'PM') hour24 += 12;
  const safeMin = Number.isFinite(minNum) && minNum >= 0 && minNum <= 59 ? minNum : 0;
  return new Date(
    Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate(), hour24, safeMin, 0)
  );
}

function toBit(val: unknown): number {
  return val === true || val === 1 || val === '1' || val === 'True' || val === 'true' ? 1 : 0;
}

function clip(val: unknown, maxLen: number): string {
  return String(val ?? '').trim().slice(0, maxLen);
}

async function resolveCycleDate(patId: number, satId: number, cycId: string, fallback?: unknown): Promise<Date> {
  if (fallback && String(fallback).trim()) {
    return parseUtcDate(fallback);
  }
  try {
    const dates = await getClinicalCycleDates(patId, satId);
    const match = dates.find((d) => d.cycId.trim().toLowerCase() === cycId.trim().toLowerCase());
    if (match?.cycleDate) return parseUtcDate(match.cycleDate);
  } catch {
    // ignore
  }
  return parseUtcDate(new Date());
}

interface TransferLookupData {
  doctors: Awaited<ReturnType<typeof getClinicalDoctors>>;
  procedures: Array<{ id: number; name: string }>;
  catheters: Array<{ id: number; name: string }>;
  patients: Array<{ id: number; name: string }>;
}

const lookupsCache = new Map<number, { data: TransferLookupData; expiresAt: number }>();

export async function getTransferLookups(satId = 0): Promise<TransferLookupData> {
  const cacheKey = satId || 1;
  const cached = lookupsCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  if (!isDbConfigured()) {
    const doctors = await getClinicalDoctors();
    return {
      doctors,
      procedures: DEFAULT_PROCEDURES.map((name, idx) => ({ id: idx + 1, name })),
      catheters: [
        { id: 254, name: 'Wallace' },
        { id: 253, name: 'Cook' },
        { id: 255, name: 'Allywin' },
        { id: 256, name: 'Gynetics' },
        { id: 12, name: 'Devon' },
      ],
      patients: [],
    };
  }

  const [doctors, procRes, cathRes, patRes] = await Promise.all([
    getClinicalDoctors(),
    executeDRL<Record<string, unknown>>(
      'spCommonMaster',
      buildParams('@CommID,@CommName,@CatID,@QueryIndex', [0, '', 33, 1])
    ).catch(() => null),
    executeDRL<Record<string, unknown>>(
      'spCommonMaster',
      buildParams('@CommID,@CommName,@CatID,@QueryIndex', [0, '', 9, 1])
    ).catch(() => null),
    executeDRL<Record<string, unknown>>(
      'spPatientMasterExtDRL',
      buildParams('@PatID,@SatID,@QueryIndex', [0, cacheKey, 3])
    ).catch(() => null),
  ]);

  const seen = new Set<string>();
  let procedures = (procRes?.recordset || [])
    .map((r) => ({ id: Number(r.ID), name: String(r.Name || '').trim() }))
    .filter((r) => {
      if (!r.name || seen.has(r.name)) return false;
      seen.add(r.name);
      return true;
    });
  if (procedures.length === 0) {
    procedures = DEFAULT_PROCEDURES.map((name, idx) => ({ id: idx + 1, name }));
  }

  const catheters = (cathRes?.recordset || [])
    .map((r) => ({ id: Number(r.ID), name: String(r.Name || '').trim() }))
    .filter((r) => Boolean(r.name));

  let patients = (patRes?.recordset || []).map((r) => ({
    id: Number(r.ID ?? r.PatID ?? 0),
    name: String(r.Name ?? r.PatName ?? '').trim(),
  }));

  if (patients.length === 0) {
    try {
      const recRes = await executeDRL<Record<string, unknown>>(
        'getRecipientCycle',
        buildParams('@Type,@RecipientId', ['Recipient', '0'])
      );
      patients = (recRes.recordset || []).map((r) => ({
        id: Number(r.PatId ?? r.PatID ?? 0),
        name: String(r.PatName ?? '').trim(),
      }));
    } catch {
      patients = [];
    }
  }

  const result = { doctors, procedures, catheters, patients };
  lookupsCache.set(cacheKey, { data: result, expiresAt: Date.now() + 60_000 });
  return result;
}

export async function getDonorAllottedCounts(
  module: TransferModuleKind,
  patId: number,
  satId: number,
  cycId: string,
  cycleDateStr?: string
): Promise<{ ivf: number; icsi: number; sourceLabel: string }> {
  if (!isDbConfigured() || !patId || !cycId) {
    return {
      ivf: 0,
      icsi: 0,
      sourceLabel: module === 'et' ? 'Cleaved embryos (IVF/ICSI)' : 'KeepForBlast from ET',
    };
  }

  const cycDate = await resolveCycleDate(patId, satId, cycId, cycleDateStr);

  if (module === 'et') {
    let ivf = 0;
    let icsi = 0;
    try {
      const ivfRes = await executeDRL<Record<string, unknown>>(
        'spIVFExtDRL',
        buildParams('@PatID,@SatID,@CycID,@IVFCycleDate,@QueryIndex', [patId, satId || 0, cycId.trim(), cycDate, 1])
      );
      const ivfRow = ivfRes.recordset?.[0];
      if (ivfRow) {
        ivf =
          Math.round(rowNum(ivfRow, 'IVFFMetaICleaved')) +
          Math.round(rowNum(ivfRow, 'IVFFMetaIICleaved')) +
          Math.round(rowNum(ivfRow, 'IVFFGVCleaved'));
      }
    } catch {
      // ignore
    }

    try {
      const icsiRes = await executeDRL<Record<string, unknown>>(
        'spICSIExtDRL',
        buildParams('@PatID,@SatID,@CycID,@ICSICycleDate,@QueryIndex', [patId, satId || 0, cycId.trim(), cycDate, 1])
      );
      const icsiRow = icsiRes.recordset?.[0];
      if (icsiRow) {
        icsi =
          Math.round(rowNum(icsiRow, 'ICSIFMetaICleaved')) +
          Math.round(rowNum(icsiRow, 'ICSIFMetaIICleaved')) +
          Math.round(rowNum(icsiRow, 'ICSIFGVCleaved'));
      }
    } catch {
      // ignore
    }

    return { ivf, icsi, sourceLabel: 'Cleaved embryos from IVF & ICSI' };
  }

  let ivf = 0;
  let icsi = 0;
  try {
    const btCounts = await executeDRL<Record<string, unknown>>(
      'spBTTransferNoteExtDRL',
      buildParams('@CycID,@BTCycleDate,@PatID,@SatID,@QueryIndex', [cycId.trim(), cycDate, patId, satId || 0, 3])
    );
    for (const r of btCounts.recordset || []) {
      const src = rowVal(r, 'ETEDSource').trim().toUpperCase();
      const cnt = Math.round(rowNum(r, 'ETCount'));
      if (src === 'IVF') ivf = cnt;
      else if (src === 'ICSI') icsi = cnt;
    }
  } catch {
    // ignore
  }

  return { ivf, icsi, sourceLabel: 'Embryos marked KeepForBlast in ET' };
}

export async function getRecipientCyclesList(recipientId: number): Promise<string[]> {
  if (!isDbConfigured() || !recipientId) return [];
  try {
    const res = await executeDRL<Record<string, unknown>>(
      'getRecipientCycle',
      buildParams('@Type,@RecipientId', ['Cyc', String(recipientId)])
    );
    return (res.recordset || [])
      .map((r) => String(r.cycId ?? r.CycID ?? '').trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

export async function getDonorCyclesList(patId: number, satId: number) {
  return getClinicalCycleDates(patId, satId);
}

async function execSpLoadTransferNote(
  module: TransferModuleKind,
  patId: number,
  satId: number,
  cycId: string,
  cycDate: Date
) {
  const proc = module === 'et' ? 'spETTransferNoteExtDRL' : 'spBTTransferNoteExtDRL';
  const col = module === 'et' ? '@ETCycleDate' : '@BTCycleDate';
  const res = await executeDRL<Record<string, unknown>>(
    proc,
    buildParams(`@CycID,${col},@PatID,@SatID,@QueryIndex`, [cycId.trim(), cycDate, patId, satId, 1])
  );
  if (res.recordset && res.recordset.length > 0) return res.recordset[0];

  // Fallback: check @QueryIndex = 1 on spETTransferNote/spBTTransferNote filtered by CycID/PatID/SatID
  const tnProc = module === 'et' ? 'spETTransferNote' : 'spBTTransferNote';
  const tnCsv =
    module === 'et'
      ? '@ETID,@ETTNID,@PatID,@SatID,@CycID,@ETTNDate,@ETCycleDate,@ETTNDateOfCreation,@ETTNDiagnosis,@ETTNProc,@ETTNEmbryologist,@ETTNSurgeon,@ETTNAnesthesia,@ETTNAnesOther,@ETTNComplication,@ETTNCompNote,@ETTNFBE,@ETTNFAV,@ETTNFRV,@ETTNFAx,@ETTNFTR,@ETTNFMTD,@ETTNFDR,@ETTNFUG,@ETTNCCCD,@ETTNCLaboTech,@ETTNCSoftPass,@ETTNCCook,@ETTNCDNone,@ETTNCDSome,@ETTNCDModerate,@ETTNCDSignificant,@ETTNNCatheter,@ETTNNWallace,@ETTNNMarrs,@ETTNNDifficult,@ETTNNDNone,@ETTNNDSome,@ETTNNDModerate,@ETTNNDSignificant,@ETTNDepthOfPlacement,@ETTNBloodOnCatheter,@ETTNEmbryoRemaining,@ETTNOperTech,@ETTNComments,@QueryIndex'
      : '@BTID,@BTTNID,@PatID,@SatID,@CycID,@BTTNDate,@BTCycleDate,@BTTNDateOfCreation,@BTTNDiagnosis,@BTTNProc,@BTTNEmbryologist,@BTTNSurgeon,@BTTNAnesthesia,@BTTNAnesOther,@BTTNComplication,@BTTNCompNote,@BTTNFBE,@BTTNFAV,@BTTNFRV,@BTTNFAx,@BTTNFTR,@BTTNFMTD,@BTTNFDR,@BTTNFUG,@BTTNCCCD,@BTTNCLaboTech,@BTTNCSoftPass,@BTTNCCook,@BTTNCDNone,@BTTNCDSome,@BTTNCDModerate,@BTTNCDSignificant,@BTTNNCatheter,@BTTNNWallace,@BTTNNMarrs,@BTTNNDifficult,@BTTNNDNone,@BTTNNDSome,@BTTNNDModerate,@BTTNNDSignificant,@BTTNDepthOfPlacement,@BTTNBloodOnCatheter,@BTTNEmbryoRemaining,@BTTNOperTech,@BTTNComments,@QueryIndex';
  const dummy = Array(45).fill(0);
  dummy[0] = '';
  dummy[4] = '';
  dummy[5] = cycDate;
  dummy[6] = cycDate;
  dummy[7] = cycDate;
  dummy[8] = '';
  dummy[9] = '';
  dummy[10] = '';
  dummy[13] = '';
  dummy[15] = '';
  dummy[43] = '';
  dummy[44] = '';
  const allRes = await executeDRL<Record<string, unknown>>(tnProc, buildParams(tnCsv, [...dummy, 1]));
  return (allRes.recordset || []).find(
    (r) =>
      Number(r.PatID) === patId &&
      Number(r.SatID) === satId &&
      String(r.CycID || '').trim().toLowerCase() === cycId.trim().toLowerCase()
  );
}

async function execSpLoadGrid(
  module: TransferModuleKind,
  patId: number,
  satId: number,
  cycId: string,
  cycDate: Date
) {
  if (module === 'et') {
    const res = await executeDRL<Record<string, unknown>>(
      'spETEmbryoDetailsGrid',
      buildParams(
        '@ETID,@ETEDID,@PatID,@SatID,@CycID,@ETCycleDate,@ETEDDateOfCreation,@ETEDSource,@ETEDCeller,@ETEDGrade,@ETEDAction,@ETEDRemark,@ETEDDonPatID,@QueryIndex,@ETEDLocation,@ETEDProtocolUsed,@ETEDMediaUsed,@ETEDProcedureDoneBy,@ETEDInUse,@ETEDRecipientET,@ETEDRecipientCycleET',
        ['', 0, patId, satId, cycId.trim(), cycDate, cycDate, '', 0, 0, 0, '', 0, 2, '', 0, 0, '', 0, 0, '']
      )
    );
    return res.recordset || [];
  }
  const res = await executeDRL<Record<string, unknown>>(
    'spBTBlastocystDetailsGrid',
    buildParams(
      '@BTID,@BTBDID,@PatID,@SatID,@CycID,@BTCycleDate,@BTBDDateOfCreation,@BTBDSource,@BTBDCeller,@BTBDGrade,@BTTEGrade,@BTBDAction,@BTBDRemark,@BTBDDonPatID,@QueryIndex,@BTBDLocation,@BTBDProtocolUsed,@BTBDMediaUsed,@BTBDProcedureDoneBy,@BTBDInUse,@BTBDRecipientBT,@BTBDRecipientCycleBT',
      ['', 0, patId, satId, cycId.trim(), cycDate, cycDate, '', 0, 0, 0, 0, '', 0, 2, '', 0, 0, '', 0, 0, '']
    )
  );
  return res.recordset || [];
}

async function execSpLoadSummary(
  module: TransferModuleKind,
  patId: number,
  satId: number,
  cycId: string,
  cycDate: Date
) {
  if (module === 'et') {
    const res = await executeDRL<Record<string, unknown>>(
      'spETEmbryoDetailsSummary',
      buildParams(
        '@ETID,@ETEDSID,@PatID,@SatID,@CycID,@ETCycleDate,@ETEDSDateOfCreation,@ETEDSTransfer,@ETEDSFreeze,@ETEDSBlastocyst,@ETEDSStuck,@ETEDSDiscard,@ETEDSDonate,@ETEDSDonateResearch,@ETEDSRemark,@ETDate,@QueryIndex',
        ['', 0, patId, satId, cycId.trim(), cycDate, cycDate, 0, 0, 0, 0, 0, 0, 0, '', cycDate, 2]
      )
    );
    return res.recordset?.[0] || {};
  }
  const res = await executeDRL<Record<string, unknown>>(
    'spBTBlastocystDetailsSummary',
    buildParams(
      '@BTID,@BTBDSID,@PatID,@SatID,@CycID,@BTCycleDate,@BTBDSDateOfCreation,@BTBDSTransfer,@BTBDSFreeze,@BTBDSBlastocyst,@BTBDSStuck,@BTBDSDiscard,@BTBDSDonate,@BTBDSRemark,@QueryIndex',
      ['', 0, patId, satId, cycId.trim(), cycDate, cycDate, 0, 0, 0, 0, 0, 0, '', 2]
    )
  );
  return res.recordset?.[0] || {};
}

export async function loadClinicalTransferRecord(
  module: TransferModuleKind,
  patId: number,
  satId: number,
  cycId: string,
  cycleDate?: string
) {
  const cycDate = await resolveCycleDate(patId, satId, cycId, cycleDate);
  const allotted = await getDonorAllottedCounts(module, patId, satId, cycId, cycDate.toISOString());

  if (!isDbConfigured()) {
    return { exists: false, data: null, allotted };
  }

  const idCol = module === 'et' ? 'ETID' : 'BTID';
  const cycDateCol = module === 'et' ? 'ETCycleDate' : 'BTCycleDate';

  try {
    const tnRow = await execSpLoadTransferNote(module, patId, satId, cycId, cycDate);
    if (!tnRow) {
      return { exists: false, data: null, allotted };
    }

    const effectiveCycDate = tnRow[cycDateCol] ? parseUtcDate(tnRow[cycDateCol]) : cycDate;
    const recordId = rowVal(tnRow, idCol);
    const [gridRows, sumRow] = await Promise.all([
      execSpLoadGrid(module, patId, satId, cycId, effectiveCycDate),
      execSpLoadSummary(module, patId, satId, cycId, effectiveCycDate),
    ]);

    const rowsKey = module === 'et' ? 'embryoRows' : 'blastocystRows';

    return {
      exists: true,
      allotted,
      data: {
        [idCol]: recordId,
        transferNote: tnRow,
        [rowsKey]: gridRows,
        summary: sumRow,
      },
    };
  } catch (err) {
    console.error(`Error loading ${module} record:`, err);
    return { exists: false, data: null, allotted };
  }
}

async function validateGridLocations(
  rows: Record<string, unknown>[],
  existingLocationsByRowId: Map<number, string>,
  prefix: 'ETED' | 'BTBD'
): Promise<string | null> {
  const counts = new Map<string, number>();

  for (let i = 0; i < rows.length; i++) {
    const loc = String(rows[i].location || '').trim();
    if (!loc) continue;

    if (!SEMEN_LOC_RE.test(loc) && !EMBRYO_LOC_RE.test(loc)) {
      return `Row #${i + 1}: Cryo location "${loc}" does not match SMART location format.`;
    }
    counts.set(loc.toUpperCase(), (counts.get(loc.toUpperCase()) || 0) + 1);
  }

  for (const [locUpper, cnt] of counts.entries()) {
    if (cnt > 5) {
      return `Location ${locUpper} cannot be used more than 5 times in one transfer grid.`;
    }
  }

  try {
    const inUseRes = await executeDRL<Record<string, unknown>>('getLoationInUseValidator', []);
    const activeSet = new Set(
      (inUseRes.recordset || []).map((r) => String(r.Location || '').trim().toUpperCase()).filter(Boolean)
    );
    for (let i = 0; i < rows.length; i++) {
      const loc = String(rows[i].location || '').trim();
      if (!loc) continue;
      const rowId = Number(rows[i][`${prefix}ID`] || rows[i].btBdId || rows[i].etEdId || 0);
      const prevLoc = (existingLocationsByRowId.get(rowId) || '').trim();
      if (activeSet.has(loc.toUpperCase()) && prevLoc.toUpperCase() !== loc.toUpperCase()) {
        return `Location ${loc} (Row #${i + 1}) is already in use in Cryo storage.`;
      }
    }
  } catch {
    // non-fatal
  }

  return null;
}

export async function saveClinicalTransferRecord(
  module: TransferModuleKind,
  payload: Record<string, unknown>
) {
  if (!isDbConfigured()) {
    return {
      success: true,
      message: `${module.toUpperCase()} record saved (offline/demo mode).`,
      data: { [module === 'et' ? 'etId' : 'btId']: 'DEMO-1' },
    };
  }

  const patId = Number(payload.patId || 0);
  const satId = Number(payload.satId || 0);
  const cycId = String(payload.cycId || '').trim();
  const idCol = module === 'et' ? 'ETID' : 'BTID';
  const prefix = module === 'et' ? 'ETED' : 'BTBD';
  const tnPrefix = module === 'et' ? 'ETTN' : 'BTTN';
  const tnTable = module === 'et' ? 'ETTransferNote' : 'BTTransferNote';
  const cycDateCol = module === 'et' ? 'ETCycleDate' : 'BTCycleDate';
  const tn = (payload.transferNote as Record<string, unknown>) || {};
  const summary = (payload.summary as Record<string, unknown>) || {};
  const rowsKey = module === 'et' ? 'embryoRows' : 'blastocystRows';
  const rows = (payload[rowsKey] as Record<string, unknown>[]) || [];

  if (!patId || !cycId) {
    return { success: false, message: 'Patient ID and Cycle ID are required.', data: {} };
  }

  const cycleDate = await resolveCycleDate(patId, satId, cycId, payload.cycleDate);

  try {
    const existingTn = await execSpLoadTransferNote(module, patId, satId, cycId, cycleDate);
    const effectiveCycDate = existingTn?.[cycDateCol] ? parseUtcDate(existingTn[cycDateCol]) : cycleDate;
    const existingGrid = existingTn ? await execSpLoadGrid(module, patId, satId, cycId, effectiveCycDate) : [];

    const existingLocations = new Map<number, string>();
    const existingRowIds = new Set<number>();
    for (const r of existingGrid) {
      const id = Number(r[`${prefix}ID`] || 0);
      if (id > 0) {
        existingRowIds.add(id);
        existingLocations.set(id, String(r[`${prefix}Location`] || ''));
      }
    }

    const locErr = await validateGridLocations(rows, existingLocations, prefix);
    if (locErr) {
      return { success: false, message: locErr, data: {} };
    }

    const existingRecId = existingTn ? rowVal(existingTn, idCol).trim() : '';
    const existingTnId = existingTn ? Number(existingTn[`${tnPrefix}ID`] || 0) : 0;
    const isUpdate = Boolean(existingRecId);
    let recordId = existingRecId || String(payload[module === 'et' ? 'etId' : 'btId'] || '').trim();

    if (!recordId) {
      let maxCnt = 0;
      try {
        const extProc = module === 'et' ? 'spETTransferNoteExtDRL' : 'spBTTransferNoteExtDRL';
        const cntRes = await executeDRL<Record<string, unknown>>(
          extProc,
          buildParams(`@CycID,@${cycDateCol},@PatID,@SatID,@QueryIndex`, ['', parseUtcDate(new Date()), patId, satId, 2])
        );
        const firstVal = Object.values(cntRes.recordset?.[0] || {})[0];
        maxCnt = Number(firstVal || 0);
      } catch {
        maxCnt = 0;
      }
      recordId = `${module.toUpperCase()}${satId}${patId}${maxCnt + 1}`;
    }

    const tnDate = combineDateAndTime(tn.transferDate, tn.transferHour, tn.transferMinute, tn.transferAmPm);
    const creationDate = parseUtcDate(new Date());
    const depthVal = Number(tn.depthOfPlacement || 0);
    const procName = clip(tn.procedure || '', 25);
    const surgeonId = Number(tn.surgeon || 0) || 0;
    const progVal = Number(tn.progesterone || 0) || 0;
    const catheterId = Number(tn.catheterId || 0) || 0;

    // 1. Save Transfer Note via SP
    const tnProc = module === 'et' ? 'spETTransferNote' : 'spBTTransferNote';
    const tnCsv =
      module === 'et'
        ? '@ETID,@ETTNID,@PatID,@SatID,@CycID,@ETTNDate,@ETCycleDate,@ETTNDateOfCreation,@ETTNDiagnosis,@ETTNProc,@ETTNEmbryologist,@ETTNSurgeon,@ETTNAnesthesia,@ETTNAnesOther,@ETTNComplication,@ETTNCompNote,@ETTNFBE,@ETTNFAV,@ETTNFRV,@ETTNFAx,@ETTNFTR,@ETTNFMTD,@ETTNFDR,@ETTNFUG,@ETTNCCCD,@ETTNCLaboTech,@ETTNCSoftPass,@ETTNCCook,@ETTNCDNone,@ETTNCDSome,@ETTNCDModerate,@ETTNCDSignificant,@ETTNNCatheter,@ETTNNWallace,@ETTNNMarrs,@ETTNNDifficult,@ETTNNDNone,@ETTNNDSome,@ETTNNDModerate,@ETTNNDSignificant,@ETTNDepthOfPlacement,@ETTNBloodOnCatheter,@ETTNEmbryoRemaining,@ETTNOperTech,@ETTNComments,@QueryIndex'
        : '@BTID,@BTTNID,@PatID,@SatID,@CycID,@BTTNDate,@BTCycleDate,@BTTNDateOfCreation,@BTTNDiagnosis,@BTTNProc,@BTTNEmbryologist,@BTTNSurgeon,@BTTNAnesthesia,@BTTNAnesOther,@BTTNComplication,@BTTNCompNote,@BTTNFBE,@BTTNFAV,@BTTNFRV,@BTTNFAx,@BTTNFTR,@BTTNFMTD,@BTTNFDR,@BTTNFUG,@BTTNCCCD,@BTTNCLaboTech,@BTTNCSoftPass,@BTTNCCook,@BTTNCDNone,@BTTNCDSome,@BTTNCDModerate,@BTTNCDSignificant,@BTTNNCatheter,@BTTNNWallace,@BTTNNMarrs,@BTTNNDifficult,@BTTNNDNone,@BTTNNDSome,@BTTNNDModerate,@BTTNNDSignificant,@BTTNDepthOfPlacement,@BTTNBloodOnCatheter,@BTTNEmbryoRemaining,@BTTNOperTech,@BTTNComments,@QueryIndex';

    await executeDML(
      tnProc,
      buildParams(tnCsv, [
        recordId,
        isUpdate ? existingTnId : 0,
        patId,
        satId,
        cycId,
        tnDate,
        effectiveCycDate,
        creationDate,
        clip(tn.diagnosis, 25),
        procName,
        clip(tn.embryologist, 25),
        surgeonId,
        toBit(tn.anesthesia),
        clip(tn.anesthesiaOther, 25),
        toBit(tn.complication),
        clip(tn.complicationNote, 50),
        Number(tn.fbe || 0) ? 1 : 0,
        toBit(tn.fav),
        toBit(tn.frv),
        toBit(tn.fax),
        Number(tn.ftr || 0) ? 1 : 0,
        Number(tn.fmtd || 0) ? 1 : 0,
        Number(tn.fdr || 0) ? 1 : 0,
        Number(tn.fug || 0) ? 1 : 0,
        toBit(tn.catheterCcd),
        toBit(tn.catheterLaboTech),
        toBit(tn.catheterSoftPass),
        toBit(tn.catheterCook),
        toBit(tn.difficultyNone),
        toBit(tn.difficultySome),
        toBit(tn.difficultyModerate),
        toBit(tn.difficultySignificant),
        toBit(tn.nextCatheter),
        toBit(tn.nextWallace),
        toBit(tn.nextMarrs),
        toBit(tn.nextDifficult),
        toBit(tn.nextDifficultyNone),
        toBit(tn.nextDifficultySome),
        toBit(tn.nextDifficultyModerate),
        toBit(tn.nextDifficultySignificant),
        Number.isFinite(depthVal) ? depthVal : 0,
        Number(tn.bloodOnCatheter || 0),
        Number(tn.embryoRemaining || 0) ? 1 : 0,
        clip(tn.operTech, 500),
        clip(tn.comments, 500),
        isUpdate ? 12 : 11,
      ])
    );

    // Optional Progesterone / Catheter / Monitoring day sync (non-fatal if direct table ACL differs)
    try {
      await executeText(
        `UPDATE ${tnTable}
         SET ${tnPrefix}Prog = @Prog,
             ${tnPrefix}Proc = @Proc,
             ${tnPrefix}CatheterId = @Cath
         WHERE PatID = @PatID AND SatID = @SatID AND LTRIM(RTRIM(CycID)) = @CycID AND ${idCol} = @RecordID`,
        [
          { name: '@Prog', value: progVal },
          { name: '@Proc', value: procName },
          { name: '@Cath', value: catheterId > 0 ? catheterId : null },
          { name: '@PatID', value: patId },
          { name: '@SatID', value: satId },
          { name: '@CycID', value: cycId },
          { name: '@RecordID', value: recordId },
        ]
      );
      if (progVal > 0) {
        const transferDay = parseUtcDate(tn.transferDate || new Date());
        await executeText(
          `IF EXISTS (SELECT 1 FROM CycMonitoringChartRemDay WHERE PatID = @PatID AND SatID = @SatID AND LTRIM(RTRIM(CycID)) = @CycID AND CycMCRDDate = @ETDate)
             UPDATE CycMonitoringChartRemDay SET CycMCRDFProg = @Prog WHERE PatID = @PatID AND SatID = @SatID AND LTRIM(RTRIM(CycID)) = @CycID AND CycMCRDDate = @ETDate
           ELSE
             INSERT INTO CycMonitoringChartRemDay (CycID, PatID, SatID, CycMCRDDate, CycMCRDFProg)
             VALUES (@CycID, @PatID, @SatID, @ETDate, @Prog)`,
          [
            { name: '@Prog', value: progVal },
            { name: '@PatID', value: patId },
            { name: '@SatID', value: satId },
            { name: '@CycID', value: cycId },
            { name: '@ETDate', value: transferDay },
          ]
        );
      }
    } catch {
      // ignore if table-level ACL prevents direct UPDATE
    }

    // 2. Save Grid Rows & delete removed rows via SP (spETEmbryoDetailsGrid / spBTBlastocystDetailsGrid)
    const incomingRowIds = new Set<number>();
    const defaultDonPatId = Number(payload.donPatId || patId) || patId;
    const protocolUsed = Number(payload.protocolUsed ?? tn.protocolUsed ?? 1) || 1;
    const mediaUsed = Number(payload.mediaUsed ?? tn.mediaUsed ?? 1) || 1;
    const procedureDoneBy = clip(payload.procedureDoneBy ?? tn.procedureDoneBy ?? '', 100);
    const gridProc = module === 'et' ? 'spETEmbryoDetailsGrid' : 'spBTBlastocystDetailsGrid';

    for (const r of rows) {
      const source = clip(r.source || 'IVF', 10).toUpperCase();
      const celler = Number(r.celler || 0);
      const grade = Number(r.grade || 0);
      const teGrade = Number(r.teGrade || 0);
      const action = Number(r.action || 0);
      const remark = clip(r.remark || '', 500);
      const location = clip(r.location || '', 50);
      const inUse = action === 2 && Boolean(location);
      const donPatId = Number(r.donPatId || defaultDonPatId) || patId;
      const recipientId = action === 6 ? Number(r.recipient || 0) || 0 : 0;
      const recipientCycle = action === 6 ? clip(r.recipientCycle || '', 10) : '';
      const rowId = Number(r[`${prefix}ID`] || r.btBdId || r.etEdId || 0);
      const isExisting = rowId > 0 && existingRowIds.has(rowId);
      if (isExisting) incomingRowIds.add(rowId);

      if (module === 'bt') {
        await executeDML(
          gridProc,
          buildParams(
            '@BTID,@BTBDID,@PatID,@SatID,@CycID,@BTCycleDate,@BTBDDateOfCreation,@BTBDSource,@BTBDCeller,@BTBDGrade,@BTTEGrade,@BTBDAction,@BTBDRemark,@BTBDDonPatID,@QueryIndex,@BTBDLocation,@BTBDProtocolUsed,@BTBDMediaUsed,@BTBDProcedureDoneBy,@BTBDInUse,@BTBDRecipientBT,@BTBDRecipientCycleBT',
            [
              recordId,
              isExisting ? rowId : 0,
              patId,
              satId,
              cycId,
              effectiveCycDate,
              creationDate,
              source,
              celler,
              grade,
              teGrade,
              action,
              remark,
              donPatId,
              isExisting ? 12 : 11,
              location,
              protocolUsed,
              mediaUsed,
              procedureDoneBy,
              inUse ? 1 : 0,
              recipientId,
              recipientCycle || null,
            ]
          )
        );
      } else {
        await executeDML(
          gridProc,
          buildParams(
            '@ETID,@ETEDID,@PatID,@SatID,@CycID,@ETCycleDate,@ETEDDateOfCreation,@ETEDSource,@ETEDCeller,@ETEDGrade,@ETEDAction,@ETEDRemark,@ETEDDonPatID,@QueryIndex,@ETEDLocation,@ETEDProtocolUsed,@ETEDMediaUsed,@ETEDProcedureDoneBy,@ETEDInUse,@ETEDRecipientET,@ETEDRecipientCycleET',
            [
              recordId,
              isExisting ? rowId : 0,
              patId,
              satId,
              cycId,
              effectiveCycDate,
              creationDate,
              source,
              celler,
              grade,
              action,
              remark,
              donPatId,
              isExisting ? 12 : 11,
              location,
              protocolUsed,
              mediaUsed,
              procedureDoneBy,
              inUse ? 1 : 0,
              recipientId,
              recipientCycle || null,
            ]
          )
        );
      }
    }

    for (const oldId of existingRowIds) {
      if (!incomingRowIds.has(oldId)) {
        if (module === 'bt') {
          await executeDML(
            gridProc,
            buildParams(
              '@BTID,@BTBDID,@PatID,@SatID,@CycID,@BTCycleDate,@BTBDDateOfCreation,@BTBDSource,@BTBDCeller,@BTBDGrade,@BTTEGrade,@BTBDAction,@BTBDRemark,@BTBDDonPatID,@QueryIndex,@BTBDLocation,@BTBDProtocolUsed,@BTBDMediaUsed,@BTBDProcedureDoneBy,@BTBDInUse,@BTBDRecipientBT,@BTBDRecipientCycleBT',
              [recordId, oldId, patId, satId, cycId, effectiveCycDate, creationDate, '', 0, 0, 0, 0, '', patId, 13, '', 0, 0, '', 0, 0, null]
            )
          );
        } else {
          await executeDML(
            gridProc,
            buildParams(
              '@ETID,@ETEDID,@PatID,@SatID,@CycID,@ETCycleDate,@ETEDDateOfCreation,@ETEDSource,@ETEDCeller,@ETEDGrade,@ETEDAction,@ETEDRemark,@ETEDDonPatID,@QueryIndex,@ETEDLocation,@ETEDProtocolUsed,@ETEDMediaUsed,@ETEDProcedureDoneBy,@ETEDInUse,@ETEDRecipientET,@ETEDRecipientCycleET',
              [recordId, oldId, patId, satId, cycId, effectiveCycDate, creationDate, '', 0, 0, 0, '', patId, 13, '', 0, 0, '', 0, 0, null]
            )
          );
        }
      }
    }

    // 3. Save Summary via SP (spETEmbryoDetailsSummary / spBTBlastocystDetailsSummary)
    const existingSum = await execSpLoadSummary(module, patId, satId, cycId, effectiveCycDate);
    const hasSummary = Boolean(rowVal(existingSum, idCol));

    const cntTransfer = Number(summary.transfer ?? rows.filter((r) => Number(r.action) === 1).length);
    const cntFreeze = Number(summary.freeze ?? rows.filter((r) => Number(r.action) === 2).length);
    const cntStuck = Number(summary.stuck ?? rows.filter((r) => Number(r.action) === 3).length);
    const cntBlast = Number(summary.blastocyst ?? rows.filter((r) => Number(r.action) === 4).length);
    const cntDiscard = Number(summary.discard ?? rows.filter((r) => Number(r.action) === 5).length);
    const cntDonate = Number(summary.donate ?? rows.filter((r) => Number(r.action) === 6).length);
    const cntDonateRes = Number(summary.donateResearch ?? rows.filter((r) => Number(r.action) === 7).length);
    const sumRemark = clip(summary.remark || '', 500);

    if (module === 'et') {
      await executeDML(
        'spETEmbryoDetailsSummary',
        buildParams(
          '@ETID,@ETEDSID,@PatID,@SatID,@CycID,@ETCycleDate,@ETEDSDateOfCreation,@ETEDSTransfer,@ETEDSFreeze,@ETEDSBlastocyst,@ETEDSStuck,@ETEDSDiscard,@ETEDSDonate,@ETEDSDonateResearch,@ETEDSRemark,@ETDate,@QueryIndex',
          [
            recordId,
            0,
            patId,
            satId,
            cycId,
            effectiveCycDate,
            creationDate,
            cntTransfer,
            cntFreeze,
            cntBlast,
            cntStuck,
            cntDiscard,
            cntDonate,
            cntDonateRes,
            sumRemark,
            parseUtcDate(summary.etDate || payload.etDate || new Date()),
            hasSummary ? 12 : 11,
          ]
        )
      );
    } else {
      await executeDML(
        'spBTBlastocystDetailsSummary',
        buildParams(
          '@BTID,@BTBDSID,@PatID,@SatID,@CycID,@BTCycleDate,@BTBDSDateOfCreation,@BTBDSTransfer,@BTBDSFreeze,@BTBDSBlastocyst,@BTBDSStuck,@BTBDSDiscard,@BTBDSDonate,@BTBDSRemark,@QueryIndex',
          [
            recordId,
            0,
            patId,
            satId,
            cycId,
            effectiveCycDate,
            creationDate,
            cntTransfer,
            cntFreeze,
            cntBlast,
            cntStuck,
            cntDiscard,
            cntDonate,
            sumRemark,
            hasSummary ? 12 : 11,
          ]
        )
      );
    }

    return {
      success: true,
      message: `${module.toUpperCase()} record ${isUpdate ? 'updated' : 'saved'} successfully (${recordId}). Cycle Date: ${formatSmartDate(effectiveCycDate)}.`,
      data: { [module === 'et' ? 'etId' : 'btId']: recordId },
    };
  } catch (err) {
    console.error(`Error saving ${module} record:`, err);
    return {
      success: false,
      message: err instanceof Error ? err.message : `Failed to save ${module.toUpperCase()}`,
      data: {},
    };
  }
}

export async function updateSingleEmbryoLocation(
  module: TransferModuleKind,
  rowId: number,
  location: string,
  action?: number,
  patId?: number,
  satId?: number
) {
  if (!isDbConfigured()) {
    return { success: true, message: 'Mock location updated' };
  }
  try {
    const table = module === 'et' ? 'ETEmbryoDetailsGrid' : 'BTBlastocystDetailsGrid';
    const idCol = module === 'et' ? 'ETEDID' : 'BTBDID';
    const locCol = module === 'et' ? 'ETEDLocation' : 'BTBDLocation';
    const actCol = module === 'et' ? 'ETEDAction' : 'BTBDAction';
    const inUseCol = module === 'et' ? 'ETEDInUse' : 'BTBDInUse';

    const params: { name: string; value: unknown }[] = [
      { name: '@Location', value: location },
      { name: '@RowID', value: rowId },
    ];
    let query = `UPDATE ${table} SET ${locCol} = @Location, ${inUseCol} = ${location ? 1 : 0}`;
    if (action !== undefined && action > 0) {
      query += `, ${actCol} = @Action`;
      params.push({ name: '@Action', value: action });
    }
    query += ` WHERE ${idCol} = @RowID`;
    if (patId) {
      query += ` AND PatID = @PatID`;
      params.push({ name: '@PatID', value: patId });
    }
    if (satId) {
      query += ` AND SatID = @SatID`;
      params.push({ name: '@SatID', value: satId });
    }

    await executeText(query, params);
    return { success: true, message: 'Embryo location updated successfully' };
  } catch (err) {
    console.error(`Failed to update ${module} embryo location:`, err);
    return {
      success: false,
      message: err instanceof Error ? err.message : 'Failed to update embryo location',
    };
  }
}
