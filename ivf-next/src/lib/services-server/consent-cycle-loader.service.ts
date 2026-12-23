import fs from 'fs';
import path from 'path';
import { isDbConfigured } from '@/lib/db/pool';
import { executeDRL, buildParams, type ProcedureParameter } from '@/lib/db/spExecutor';
import { consentFormsRoot } from '@/lib/consent/xml-helpers';
import { getCycleCategoryDisplay } from '@/lib/services-server/reports.service';
import type {
  ArtLabEmbryoRow,
  ArtLabReportData,
  ConsentCycleData,
  EmbryoThawData,
  EtNoteData,
  FollicleMonitoringData,
  MonitoringChartData,
  OocyteAllotmentRow,
  OocyteFreezingData,
  OocyteThawData,
  ScheduleSheetData,
} from '@/lib/consent/cycle-data';
import type { ConsentSavedCycle } from '@/lib/services-server/consent.service';

type Row = Record<string, unknown>;

interface CycleOutcomeMeta {
  cycId: string;
  date: Date;
  typeDisplay: string;
  bhcgDate: Date | null;
}

interface PatientDbSnapshot {
  history: Row[];
  remDay: Row[];
  analysis: Row[];
  retrievals: Row[];
  etSummary: Row[];
  etGrid: Row[];
  btSummary: Row[];
  btGrid: Row[];
  oocyteLocations: Row[];
  ivfRowsByCycle: Map<string, Row[]>;
  icsiRowsByCycle: Map<string, Row[]>;
  etNoteRowsByCycle: Map<string, Row[]>;
  btNoteRowsByCycle: Map<string, Row[]>;
  ivfCyclesPresent: Set<string>;
  icsiCyclesPresent: Set<string>;
  etNoteCyclesPresent: Set<string>;
  btNoteCyclesPresent: Set<string>;
}

const DEFAULT_DATE = new Date(Date.UTC(2020, 0, 1));
const ZERO_TIME = new Date(Date.UTC(1970, 0, 1, 0, 0, 0));

function col(row: Row | null | undefined, colName: string): unknown {
  if (!row) return undefined;
  if (colName in row) return row[colName];
  const lower = colName.toLowerCase();
  const key = Object.keys(row).find((k) => k.toLowerCase() === lower);
  return key ? row[key] : undefined;
}

function safe(v: unknown): string {
  if (v === null || v === undefined) return '';
  const s = String(v).trim();
  return s.toUpperCase() === 'NULL' ? '' : s;
}

function toInt(v: unknown): number {
  if (v === null || v === undefined || v === '') return 0;
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : 0;
}

function toBool(v: unknown): boolean {
  if (v === null || v === undefined) return false;
  if (typeof v === 'boolean') return v;
  const s = String(v).trim().toLowerCase();
  return s === 'true' || toInt(v) !== 0;
}

function intStr(v: unknown): string {
  const n = toInt(v);
  return n > 0 ? String(n) : '';
}

function intZeroOk(v: unknown): string {
  if (v === null || v === undefined || v === '') return '';
  return String(toInt(v));
}

function decStr(v: unknown): string {
  if (v === null || v === undefined || v === '') return '';
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return '';
  return Number(n.toFixed(2)).toString();
}

function parseDate(v: unknown): Date | null {
  if (v === null || v === undefined || v === '') return null;
  const d = v instanceof Date ? v : new Date(String(v));
  if (Number.isNaN(d.getTime()) || d.getFullYear() <= 1905) return null;
  return d;
}

function formatDate(d: Date | null | undefined): string {
  if (!d) return '';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function formatShortDayMonth(d: Date | null | undefined): string {
  if (!d) return '';
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function formatDateDdMmmYyyy(d: Date | null | undefined): string {
  if (!d || d.getTime() <= 0) return '';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${String(d.getDate()).padStart(2, '0')}/${months[d.getMonth()]}/${d.getFullYear()}`;
}

function filterByPat(rows: Row[], patId: number): Row[] {
  if (!rows.length || patId <= 0) return rows;
  const sample = rows[0];
  const patCol = Object.keys(sample).find((k) => k.toLowerCase() === 'patid');
  if (!patCol) return rows;
  return rows.filter((r) => toInt(r[patCol]) === patId);
}

async function fillSp(spName: string, params: ProcedureParameter[]): Promise<Row[]> {
  try {
    const res = await executeDRL<Row>(spName, params);
    return (res.recordset || []) as Row[];
  } catch {
    return [];
  }
}

function lookupCommon(map: Map<number, string>, id: number): string {
  return id > 0 ? map.get(id) || '' : '';
}

function nullIfNone(s: string): string {
  const t = (s || '').trim();
  if (!t || t.toLowerCase() === 'none' || t === '-') return '';
  return t;
}

function joinNonEmpty(sep: string, a: string, b: string): string {
  if (!a) return b || '';
  if (!b) return a;
  return `${a}${sep}${b}`;
}

function resolveCryoMedia(id: number): string {
  if (id === 1) return 'Kitazato';
  if (id === 2) return 'Origio';
  if (id === 3) return 'Cook';
  return '';
}

function resolveCryoFreezeProtocol(id: number): string {
  if (id === 1) return 'Slow Freezing';
  if (id === 2) return 'Rapid Freezing';
  if (id === 3) return 'Vitrification';
  return '';
}

function resolveCryoThawProtocol(id: number): string {
  if (id === 1) return 'Slow Thaw';
  if (id === 2) return 'Rapid Thaw';
  if (id === 3) return 'Vitrification';
  return '';
}

function resolvePostThaw(val: number): string {
  if (val === 1) return 'Survived';
  if (val === 2) return 'Not Survived';
  return '';
}

function resolveThawAction(val: number): string {
  switch (val) {
    case 1: return 'Transfer';
    case 2: return 'Freeze';
    case 3: return 'Stuck';
    case 4: return 'Keep Blast';
    case 5: return 'Discard';
    case 6: return 'Donated';
    case 7: return 'Don. Res.';
    case 8: return 'Thaw';
    case 9: return 'Self';
    case 10: return 'ICSI';
    default: return '';
  }
}

function shortOocyteStage(source: string): string {
  const s = (source || '').trim().toUpperCase();
  if (s.includes('METAPHASE II') || s === 'MII') return 'MII';
  if (s.includes('METAPHASE I') || s === 'MI') return 'MI';
  if (s === 'GV' || s.includes('GERMINAL')) return 'GV';
  return s;
}

function formatD3Cellar(val: number): string {
  if (val <= 0) return '';
  if (val >= 10) return 'Multi';
  return `${val + 1} Cell`;
}

function formatD3Grade(val: number): string {
  if (val === 1) return 'I';
  if (val === 2) return 'II';
  if (val === 3) return 'III';
  if (val === 4) return 'IV';
  return '';
}

function formatBlastLetter(val: number): string {
  if (val === 1) return 'A';
  if (val === 2) return 'B';
  if (val === 3) return 'C';
  return '';
}

function cleanThawCycleId(val: string): string {
  const t = (val || '').trim();
  if (!t || t === '0' || t === '-1' || t.toLowerCase() === 'cyc000') return '';
  return t;
}

function stripMsoMarkers(val: string): string {
  return (val || '').replace(/\[\[MSO:[^\]]*\]\]/g, '').trim();
}

function resolveCycleCategory(
  cycId: string,
  outcomes: Map<string, CycleOutcomeMeta>,
  fallback: string
): string {
  if (cycId) {
    const meta = outcomes.get(cycId.toLowerCase());
    if (meta?.typeDisplay) return meta.typeDisplay;
  }
  return fallback || '';
}

function pickPreferredOrLatestCycle(
  preferredCycId: string,
  availableCycles: string[],
  strict: boolean
): string {
  const seen = new Set<string>();
  const list: string[] = [];
  for (const c of availableCycles) {
    if (!c) continue;
    const key = c.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      list.push(c);
    }
  }
  if (list.length === 0) return '';
  if (preferredCycId) {
    const exact = list.find((s) => s.toLowerCase() === preferredCycId.toLowerCase());
    if (exact) return exact;
    if (strict) return '';
  }
  return list[0];
}

function addExistingForm(list: string[], root: string, relPath: string) {
  if (!relPath || list.some((x) => x.toLowerCase() === relPath.toLowerCase())) return;
  if (root) {
    const full = path.join(root, relPath.replace(/\//g, path.sep));
    if (!fs.existsSync(full)) return;
  }
  list.push(relPath);
}

function inferIvfPresetId(
  cat: string,
  hasEt: boolean,
  hasOocFreeze: boolean,
  hasOocThaw: boolean,
  hasEmbThaw: boolean
): string {
  const c = (cat || '').toUpperCase();
  if (c.includes('DONOR') && c.includes('OOCYTE') && !c.includes('THAW') && !c.includes('RECIPIENT')) {
    return c.includes('FREEZ') ? '8' : '7';
  }
  if (c.includes('OOCYTE RECIPIEN')) return '9';
  if (c.includes('EMBRYO RECIPIEN')) return '10';
  if (hasOocThaw || c.includes('THAW OOCYTE')) {
    return c.includes('DONOR') ? '6' : '5';
  }
  if (hasEmbThaw || c.includes('FET') || c.includes('FROZEN THAW')) return '3';
  if (c.includes('FROZEN OOCYTE') || (hasOocFreeze && !hasEt)) {
    return c.includes('DONOR') ? '8' : '4';
  }
  return hasEt ? '1' : '2';
}

async function loadCommonMasterMap(): Promise<Map<number, string>> {
  const map = new Map<number, string>();
  const cats = Array.from({ length: 35 }, (_, i) => i + 1);
  const results = await Promise.all(
    cats.map((catId) =>
      fillSp(
        'spCommonMaster',
        buildParams('@CommID,@commName,@CatID,@QueryIndex', [0, '', catId, 1])
      )
    )
  );
  for (const rows of results) {
    for (const row of rows) {
      const id = toInt(col(row, 'ID') ?? col(row, 'CommID'));
      const name = safe(col(row, 'Name') ?? col(row, 'CommName'));
      if (id > 0 && name && !map.has(id)) map.set(id, name);
    }
  }
  return map;
}

async function loadDoctorMap(): Promise<Map<number, string>> {
  const map = new Map<number, string>();
  const rows = await fillSp(
    'spDoctorMasterExtDRL',
    buildParams('@DocID,@QueryIndex', [0, 1])
  );
  for (const row of rows) {
    const id = toInt(col(row, 'ID'));
    const name = safe(col(row, 'Name'));
    if (id > 0 && name && !map.has(id)) map.set(id, name);
  }
  return map;
}

async function loadCycleOutcomes(patId: number, satId: number): Promise<Map<string, CycleOutcomeMeta>> {
  const map = new Map<string, CycleOutcomeMeta>();
  const rows = filterByPat(
    await fillSp(
      'spCycOutCome',
      buildParams(
        '@CycID,@CycOID,@PatID,@SatID,@CycODate,@CycOBHCGDate,@CycODateOfCreation,@CycOValue,@CycONoSac,@CycOPTDay,@CycOOutcome,@CycOPregOpt,@CycOPregDelOpt,@CycOPostTreat,@CycOAdvice,@CycOTreatment,@QueryIndex,@CycOType',
        ['', 0, patId, satId, DEFAULT_DATE, DEFAULT_DATE, DEFAULT_DATE, '', 0, 0, 0, 0, 0, '', '', '', 1, '']
      )
    ),
    patId
  );

  rows.sort((a, b) => {
    const da = parseDate(col(a, 'CycODate'))?.getTime() || 0;
    const db = parseDate(col(b, 'CycODate'))?.getTime() || 0;
    if (db !== da) return db - da;
    return toInt(col(b, 'CycOID')) - toInt(col(a, 'CycOID'));
  });

  for (const r of rows) {
    const cycId = safe(col(r, 'CycID'));
    if (!cycId) continue;
    const key = cycId.toLowerCase();
    if (map.has(key)) continue;
    const dt = parseDate(col(r, 'CycODate')) || new Date(0);
    const rawType = safe(col(r, 'CycOType'));
    const bhcgDate = parseDate(col(r, 'CycOBHCGDate'));
    const typeDisplay = getCycleCategoryDisplay(rawType) || rawType;
    map.set(key, { cycId, date: dt, typeDisplay, bhcgDate });
  }
  return map;
}

async function loadSnapshot(
  patId: number,
  satId: number,
  outcomes: Map<string, CycleOutcomeMeta>
): Promise<PatientDbSnapshot> {
  const [history, remDay, analysis, retrievals, etSummary, etGrid, btSummary, btGrid] = await Promise.all([
    fillSp(
      'spCycHistory',
      buildParams(
        '@CycID,@CycHID,@PatID,@SatID,@CycHDateOfCreation,@CycHHeight,@CycHWeight,@CycHBMI,@AllergyID,@CycHMedSur,@CycHISG,@CycHISP,@CycHISAb,@CycHISEct,@CycHISDuration,@CycHIdio,@CycHIF,@CycHMF,@CycHDOR,@CycHOvu,@CycHTF,@CycHCF,@CycHEndo,@CycHEndoOpt,@CycHOther,@CycHOtherTXT,@CycHIndi,@CycHHAsian,@CycHHBlack,@CycHHWhite,@CycHHOther,@CycHHLMP,@CycHNHAsian,@CycHNHBlack,@CycHNHWhite,@CycHNHUnknown,@CycHHSG,@StimProtID,@CycHAttem,@CycHAttemPrev,@CycHAttemEW,@CycHCurrentDate,@CycHComments,@QueryIndex',
        [
          '', 0, patId, satId, DEFAULT_DATE, 0, 0, 0, 0, '',
          0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
          0, 0, 0, 0, 0, '', '', 0, 0, 0,
          0, DEFAULT_DATE, 0, 0, 0, 0, '', 0, 0, 0,
          0, DEFAULT_DATE, '', 1,
        ]
      )
    ).then((r) => filterByPat(r, patId)),

    fillSp(
      'spCycMonitoringChartRemDay',
      buildParams(
        '@CycID,@CycMCRDID,@PatID,@SatID,@CycMCRDDate,@CycMCRDDay,@CycMCRDFSHDrug1,@CycMCRDFSHDrug2,@CycMCRDHMGDrug1,@CycMCRDHMGDrug2,@CycMCRDCloDrug1,@CycMCRDAntaDrug1,@CycMCRDOthDrug1,@CycMCRDHCG,@CycMCRDHCGDose,@CycMCRDHCGTime,@CycMCRDHCGDate,@CycMCRDOvum,@CycMCRDOvumTime,@CycMCRDOvumDate,@CycMCRDFGnRHa,@CycMCRDFE2,@CycMCRDFLH,@CycMCRDFFSH,@CycMCRDFTSH,@CycMCRDFProl,@CycMCRDFProg,@CycMCRDFRemarks,@CycMCRDFEndometrium,@CycMCRDFTLeft,@CycMCRDFTRight,@CycMCRDTerminate,@CycMCRDReason,@CycMCRDCycStimul,@CycMCRDNote,@CycMCRDColor,@CycMCRDGridVal,@QueryIndex,@CycMCRDUltraSound',
        [
          '', 0, patId, satId, DEFAULT_DATE, 0,
          0, 0, 0, 0, 0, 0, 0,
          0, 0, ZERO_TIME, DEFAULT_DATE,
          0, ZERO_TIME, DEFAULT_DATE,
          0, 0, 0, 0, 0, 0, 0,
          '', '', 0, 0, 0, '', 0, '', '', '', 1, '',
        ]
      )
    ).then((r) => filterByPat(r, patId)),

    fillSp(
      'spCycAnalysis',
      buildParams(
        '@CycID,@CycAID,@PatID,@SatID,@CycAIndication,@CycACollProb,@CycAContamination,@CycASpermID,@CycAAbstinence,@LabOptID,@MtdID,@CycADate,@CycADateOfCreation,@AppID,@ColID,@ViscoID,@CycANMPH1,@CycANMPH2,@LiqID,@CycATimeOfLiq,@CycAAgglut,@CycAAntibodies,@FrucID,@CycALin,@CycAVelocity,@CycApH,@CycABVol,@CycABSperms,@CycABMotility,@CycABProgMotility,@CycABGrade1,@CycABGrade2,@CycABGrade3,@CycABGrade4,@CycABWBC,@CycABRBC,@CycABECell,@CycABRCell,@CycABRecovery,@CycABHams,@CycAAVol,@CycAASperms,@CycAAMotility,@CycAAProgMotility,@CycAAS24Hr,@CycAAS12Hr,@CycAType,@CycALinearity,@QueryIndex,@CycAWTU,@CycThawDate,@CycAFreezingId',
        [
          '', 0, patId, satId, 0, 0, 0, 0, 0, 0, 0,
          DEFAULT_DATE, DEFAULT_DATE, 0, 0, 0, 0, 0, 0, '', '', '',
          0, 0, 0, 0, 0, 0, 0, 0, '', '', '', '',
          0, 0, 0, 0, '', 0, 0, 0, 0, 0, 0, 0, 0, '', 1, '', DEFAULT_DATE, '',
        ]
      )
    ).then((r) => filterByPat(r, patId)),

    fillSp(
      'spCycRetrievalExtDRL',
      buildParams('@CycID,@PatID,@SatID,@QueryIndex', ['', patId, satId, 1])
    ).then((r) => filterByPat(r, patId)),

    fillSp(
      'spETEmbryoDetailsSummary',
      buildParams(
        '@ETID,@ETEDSID,@PatID,@SatID,@CycID,@ETCycleDate,@ETEDSDateOfCreation,@ETEDSTransfer,@ETEDSFreeze,@ETEDSBlastocyst,@ETEDSStuck,@ETEDSDiscard,@ETEDSDonate,@ETEDSDonateResearch,@ETEDSRemark,@ETDate,@QueryIndex',
        ['', 0, patId, satId, '', DEFAULT_DATE, DEFAULT_DATE, 0, 0, 0, 0, 0, 0, 0, '', DEFAULT_DATE, 1]
      )
    ).then((r) => filterByPat(r, patId)),

    fillSp(
      'spETEmbryoDetailsGrid',
      buildParams(
        '@ETID,@ETEDID,@PatID,@SatID,@CycID,@ETCycleDate,@ETEDDateOfCreation,@ETEDSource,@ETEDCeller,@ETEDGrade,@ETEDAction,@ETEDRemark,@ETEDDonPatID,@QueryIndex,@ETEDLocation,@ETEDProtocolUsed,@ETEDMediaUsed,@ETEDProcedureDoneBy,@ETEDInUse,@ETEDRecipientET,@ETEDRecipientCycleET',
        ['', 0, patId, satId, '', DEFAULT_DATE, DEFAULT_DATE, '', 0, 0, 0, '', 0, 1, '', 0, 0, '', 0, 0, '']
      )
    ).then((r) => filterByPat(r, patId)),

    fillSp(
      'spBTBlastocystDetailsSummary',
      buildParams(
        '@BTID,@BTBDSID,@PatID,@SatID,@CycID,@BTCycleDate,@BTBDSDateOfCreation,@BTBDSTransfer,@BTBDSFreeze,@BTBDSBlastocyst,@BTBDSStuck,@BTBDSDiscard,@BTBDSDonate,@BTBDSRemark,@QueryIndex',
        ['', 0, patId, satId, '', DEFAULT_DATE, DEFAULT_DATE, 0, 0, 0, 0, 0, 0, '', 1]
      )
    ).then((r) => filterByPat(r, patId)),

    fillSp(
      'spBTBlastocystDetailsGrid',
      buildParams(
        '@BTID,@BTBDID,@PatID,@SatID,@CycID,@BTCycleDate,@BTBDDateOfCreation,@BTBDSource,@BTBDCeller,@BTBDGrade,@BTTEGrade,@BTBDAction,@BTBDRemark,@BTBDDonPatID,@QueryIndex,@BTBDLocation,@BTBDProtocolUsed,@BTBDMediaUsed,@BTBDProcedureDoneBy,@BTBDInUse,@BTBDRecipientBT,@BTBDRecipientCycleBT',
        ['', 0, patId, satId, '', DEFAULT_DATE, DEFAULT_DATE, '', 0, 0, 0, 0, '', 0, 1, '', 0, 0, '', 0, 0, '']
      )
    ).then((r) => filterByPat(r, patId)),
  ]);

  const oocyteLocations: Row[] = [];
  const ivfRowsByCycle = new Map<string, Row[]>();
  const icsiRowsByCycle = new Map<string, Row[]>();
  const etNoteRowsByCycle = new Map<string, Row[]>();
  const btNoteRowsByCycle = new Map<string, Row[]>();
  const ivfCyclesPresent = new Set<string>();
  const icsiCyclesPresent = new Set<string>();
  const etNoteCyclesPresent = new Set<string>();
  const btNoteCyclesPresent = new Set<string>();

  const cycleList = Array.from(outcomes.values()).filter((x) => Boolean(x.cycId));
  await Promise.all(
    cycleList.map(async (meta) => {
      const cycDate = meta.date.getTime() > 0 ? meta.date : DEFAULT_DATE;
      const key = meta.cycId.toLowerCase();
      const [oocRows, ivfRows, icsiRows, etNoteRows, btNoteRows] = await Promise.all([
        fillSp(
          'spCycOocytesLocation',
          buildParams(
            '@PatID,@SatID,@Source,@Location,@CycID,@ProcDoneBy,@MediaUsed,@ProtocolUsed,@OocytesID,@QueryIndex',
            [patId, satId, '', '', meta.cycId, '', 0, 0, 0, 1]
          )
        ),
        fillSp(
          'spIVFExtDRL',
          buildParams('@PatID,@SatID,@CycID,@IVFCycleDate,@QueryIndex', [patId, satId, meta.cycId, cycDate, 1])
        ).then((r) => filterByPat(r, patId)),
        fillSp(
          'spICSIExtDRL',
          buildParams('@PatID,@SatID,@CycID,@ICSICycleDate,@QueryIndex', [patId, satId, meta.cycId, cycDate, 1])
        ).then((r) => filterByPat(r, patId)),
        fillSp(
          'spETTransferNoteExtDRL',
          buildParams('@CycID,@ETCycleDate,@PatID,@SatID,@QueryIndex', [meta.cycId, cycDate, patId, satId, 1])
        ).then((r) => filterByPat(r, patId)),
        fillSp(
          'spBTTransferNoteExtDRL',
          buildParams('@CycID,@BTCycleDate,@PatID,@SatID,@QueryIndex', [meta.cycId, cycDate, patId, satId, 1])
        ).then((r) => filterByPat(r, patId)),
      ]);

      if (oocRows.length) oocyteLocations.push(...oocRows);
      if (ivfRows.length) {
        ivfCyclesPresent.add(meta.cycId);
        ivfRowsByCycle.set(key, ivfRows);
      }
      if (icsiRows.length) {
        icsiCyclesPresent.add(meta.cycId);
        icsiRowsByCycle.set(key, icsiRows);
      }
      if (etNoteRows.length) {
        etNoteCyclesPresent.add(meta.cycId);
        etNoteRowsByCycle.set(key, etNoteRows);
      }
      if (btNoteRows.length) {
        btNoteCyclesPresent.add(meta.cycId);
        btNoteRowsByCycle.set(key, btNoteRows);
      }
    })
  );

  return {
    history,
    remDay,
    analysis,
    retrievals,
    etSummary,
    etGrid,
    btSummary,
    btGrid,
    oocyteLocations,
    ivfRowsByCycle,
    icsiRowsByCycle,
    etNoteRowsByCycle,
    btNoteRowsByCycle,
    ivfCyclesPresent,
    icsiCyclesPresent,
    etNoteCyclesPresent,
    btNoteCyclesPresent,
  };
}

function loadOocyteFreezing(
  snap: PatientDbSnapshot,
  preferred: string,
  outcomes: Map<string, CycleOutcomeMeta>,
  strict: boolean
): OocyteFreezingData | null {
  const all = snap.oocyteLocations
    .filter((r) => Boolean(safe(col(r, 'Location'))))
    .map((r) => ({
      oocytesId: toInt(col(r, 'OocytesID')),
      cycId: safe(col(r, 'CycID')),
      source: safe(col(r, 'Source')),
      location: safe(col(r, 'Location')),
      mediaId: toInt(col(r, 'MediaUsed')),
      protoId: toInt(col(r, 'ProtocolUsed')),
      doneBy: safe(col(r, 'ProcDoneBy')),
      created: parseDate(col(r, 'DateOfCreation')),
    }))
    .sort((a, b) => {
      const da = a.created?.getTime() || 0;
      const db = b.created?.getTime() || 0;
      if (db !== da) return db - da;
      return a.oocytesId - b.oocytesId;
    });

  if (!all.length) return null;
  const chosen = pickPreferredOrLatestCycle(preferred, all.map((x) => x.cycId), strict);
  if (!chosen) return null;
  const subset = all.filter((x) => x.cycId.toLowerCase() === chosen.toLowerCase());
  if (!subset.length) return null;

  const minDate = subset.reduce<Date | null>(
    (acc, x) => (!x.created ? acc : !acc || x.created < acc ? x.created : acc),
    null
  );

  const res: OocyteFreezingData = {
    cycleId: chosen,
    category: resolveCycleCategory(chosen, outcomes, 'Frozen Oocyte'),
    freezeDate: formatDate(minDate),
    media: resolveCryoMedia(subset.find((x) => x.mediaId > 0)?.mediaId || 0),
    protocol: resolveCryoFreezeProtocol(subset.find((x) => x.protoId > 0)?.protoId || 0),
    doneBy: subset.find((x) => Boolean(x.doneBy))?.doneBy || '',
    totalMii: 0,
    totalMi: 0,
    totalGv: 0,
    rows: [],
  };

  for (const item of subset) {
    const st = shortOocyteStage(item.source);
    if (st === 'MII') res.totalMii += 1;
    else if (st === 'MI') res.totalMi += 1;
    else if (st === 'GV') res.totalGv += 1;

    if (res.rows.length < 25) {
      res.rows.push({
        location: item.location,
        cellStage: item.source,
        cellGrade: st,
        remarks: '',
      });
    }
  }
  return res;
}

interface OocyteThawInternal {
  oocytesId: number;
  cycId: string;
  source: string;
  location: string;
  inUse: boolean;
  freezeDate: Date | null;
  postThaw: number;
  thawAction: number;
  recipient: number;
  recipientCycId: string;
  thawCycleId: string;
  thawDoneBy: string;
  thawMediaId: number;
  thawProtoId: number;
}

function buildAllotment(label: string, grp: OocyteThawInternal[], patId: number, cycId: string): OocyteAllotmentRow {
  return {
    label,
    total: grp.length,
    mii: grp.filter((x) => shortOocyteStage(x.source) === 'MII').length,
    mi: grp.filter((x) => shortOocyteStage(x.source) === 'MI').length,
    gv: grp.filter((x) => shortOocyteStage(x.source) === 'GV').length,
    patientId: patId > 0 ? `IVF${patId}` : '',
    cycleId: cycId || '',
  };
}

function buildOocyteThawData(
  rows: OocyteThawInternal[],
  patId: number,
  remaining: number,
  outcomes: Map<string, CycleOutcomeMeta>
): OocyteThawData {
  const thawCyc = rows.find((x) => x.thawCycleId)?.thawCycleId || rows.find((x) => x.cycId)?.cycId || '';
  const srcCyc = rows.find((x) => x.cycId)?.cycId || '';
  const meta = thawCyc ? outcomes.get(thawCyc.toLowerCase()) : undefined;
  const thawDt = meta && meta.date.getTime() > 0 ? meta.date : null;
  const minFreeze = rows.reduce<Date | null>(
    (acc, x) => (!x.freezeDate ? acc : !acc || x.freezeDate < acc ? x.freezeDate : acc),
    null
  );

  const d: OocyteThawData = {
    sourceCycleId: srcCyc,
    thawCycleId: thawCyc,
    category: resolveCycleCategory(thawCyc, outcomes, 'Oocyte Thaw'),
    freezeDate: formatDate(minFreeze),
    thawDate: formatDate(thawDt),
    media: resolveCryoMedia(rows.find((x) => x.thawMediaId > 0)?.thawMediaId || 0),
    protocol: resolveCryoThawProtocol(rows.find((x) => x.thawProtoId > 0)?.thawProtoId || 0),
    doneBy: rows.find((x) => Boolean(x.thawDoneBy))?.thawDoneBy || '',
    totalThawed: rows.length,
    survived: rows.filter((x) => x.postThaw === 1).length,
    notSurvived: rows.filter((x) => x.postThaw === 2).length,
    donated: rows.filter((x) => x.thawAction === 6 || x.recipient > 0).length,
    usedForSelf: rows.filter(
      (x) =>
        x.thawAction === 9 ||
        x.thawAction === 10 ||
        (x.postThaw === 1 && x.recipient === 0 && x.thawAction !== 5 && x.thawAction !== 6)
    ).length,
    remaining,
    rows: [],
    allotments: [],
  };

  for (const item of rows.slice(0, 10)) {
    const targetPat = item.recipient > 0 ? item.recipient : patId;
    const targetCyc = item.recipientCycId || item.thawCycleId || item.cycId;
    d.rows.push({
      location: item.location,
      freezingStageGrade: item.source,
      postThaw: resolvePostThaw(item.postThaw),
      fate: resolveThawAction(item.thawAction),
      patientId: targetPat > 0 ? `IVF${targetPat}` : '',
      cycleId: targetCyc,
    });
  }

  const selfRows = rows.filter((x) => x.recipient <= 0);
  if (selfRows.length > 0) d.allotments.push(buildAllotment('SELF', selfRows, patId, thawCyc));

  const recGroups = new Map<number, OocyteThawInternal[]>();
  for (const r of rows.filter((x) => x.recipient > 0)) {
    const arr = recGroups.get(r.recipient) || [];
    arr.push(r);
    recGroups.set(r.recipient, arr);
  }
  let addedRec = 0;
  for (const [recId, grp] of recGroups.entries()) {
    if (addedRec >= 4) break;
    const rc = grp.find((x) => x.recipientCycId)?.recipientCycId || thawCyc;
    d.allotments.push(buildAllotment('RECEPIENT', grp, recId, rc));
    addedRec += 1;
  }

  return d;
}

function loadOocyteThaws(
  snap: PatientDbSnapshot,
  patId: number,
  preferred: string,
  outcomes: Map<string, CycleOutcomeMeta>,
  target: ConsentCycleData,
  strict: boolean
) {
  const all: OocyteThawInternal[] = snap.oocyteLocations
    .filter((r) => Boolean(safe(col(r, 'Location'))))
    .map((r) => ({
      oocytesId: toInt(col(r, 'OocytesID')),
      cycId: safe(col(r, 'CycID')),
      source: safe(col(r, 'Source')),
      location: safe(col(r, 'Location')),
      inUse: toBool(col(r, 'InUse')),
      freezeDate: parseDate(col(r, 'DateOfCreation')),
      postThaw: toInt(col(r, 'PostThaw')),
      thawAction: toInt(col(r, 'ThawAction')),
      recipient: toInt(col(r, 'Recipient')),
      recipientCycId: safe(col(r, 'RecipientCycId')),
      thawCycleId: safe(col(r, 'ThawCycleId')),
      thawDoneBy: safe(col(r, 'ThawProcDoneBy')),
      thawMediaId: toInt(col(r, 'ThawMediaUsed')),
      thawProtoId: toInt(col(r, 'ThawProtocolUsed')),
    }))
    .sort((a, b) => {
      const da = a.freezeDate?.getTime() || Number.MAX_SAFE_INTEGER;
      const db = b.freezeDate?.getTime() || Number.MAX_SAFE_INTEGER;
      if (da !== db) return da - db;
      return a.oocytesId - b.oocytesId;
    });

  if (!all.length) return;
  const remainingUnthawed = all.filter((x) => x.inUse && x.postThaw === 0 && x.thawAction === 0).length;

  const grouped = new Map<string, OocyteThawInternal[]>();
  for (const x of all) {
    if (!(x.postThaw > 0 || x.thawAction > 0 || (!x.inUse && Boolean(x.thawCycleId)))) continue;
    const key = (x.thawCycleId || x.cycId).toLowerCase();
    const arr = grouped.get(key) || [];
    arr.push(x);
    grouped.set(key, arr);
  }

  let batches = Array.from(grouped.entries()).sort((a, b) => {
    const minA = a[1].reduce((m, x) => Math.min(m, x.freezeDate?.getTime() || Number.MAX_SAFE_INTEGER), Number.MAX_SAFE_INTEGER);
    const minB = b[1].reduce((m, x) => Math.min(m, x.freezeDate?.getTime() || Number.MAX_SAFE_INTEGER), Number.MAX_SAFE_INTEGER);
    if (minA !== minB) return minA - minB;
    return Math.min(...a[1].map((x) => x.oocytesId)) - Math.min(...b[1].map((x) => x.oocytesId));
  });

  if (strict && preferred) {
    const pref = preferred.toLowerCase();
    batches = batches.filter(([k, grp]) => k === pref || grp.some((x) => x.cycId.toLowerCase() === pref));
  }
  if (!batches.length) return;

  target.oocyteThaw1 = buildOocyteThawData(batches[0][1], patId, remainingUnthawed, outcomes);
  if (batches.length > 1) {
    target.oocyteThaw2 = buildOocyteThawData(batches[1][1], patId, remainingUnthawed, outcomes);
  }
}

interface EmbryoThawInternal {
  rowId: number;
  sourceCycId: string;
  source: string;
  stageDesc: string;
  location: string;
  inUse: boolean;
  freezeDate: Date | null;
  thawDate: Date | null;
  afterAction: number;
  thawAction: number;
  thawCycleId: string;
  thawDoneBy: string;
  thawMediaId: number;
  thawProtoId: number;
  recipientPatId: number;
  recipientCycId: string;
}

function buildEmbryoThawData(
  rows: EmbryoThawInternal[],
  patId: number,
  remaining: number,
  outcomes: Map<string, CycleOutcomeMeta>
): EmbryoThawData {
  const thawCyc = rows.find((x) => x.thawCycleId)?.thawCycleId || rows.find((x) => x.sourceCycId)?.sourceCycId || '';
  let thawDt = rows.find((x) => x.thawDate)?.thawDate || null;
  if (!thawDt && thawCyc) {
    const meta = outcomes.get(thawCyc.toLowerCase());
    if (meta && meta.date.getTime() > 0) thawDt = meta.date;
  }
  const minFreeze = rows.reduce<Date | null>(
    (acc, x) => (!x.freezeDate ? acc : !acc || x.freezeDate < acc ? x.freezeDate : acc),
    null
  );

  const d: EmbryoThawData = {
    sourceCycleId: rows.find((x) => x.sourceCycId)?.sourceCycId || '',
    thawCycleId: thawCyc,
    category: resolveCycleCategory(thawCyc, outcomes, 'FET'),
    freezeDate: formatDate(minFreeze),
    thawDate: formatDate(thawDt),
    media: resolveCryoMedia(rows.find((x) => x.thawMediaId > 0)?.thawMediaId || 0),
    protocol: resolveCryoThawProtocol(rows.find((x) => x.thawProtoId > 0)?.thawProtoId || 0),
    doneBy: rows.find((x) => Boolean(x.thawDoneBy))?.thawDoneBy || '',
    totalThawed: rows.length,
    survived: rows.filter((x) => x.afterAction === 1).length,
    notSurvived: rows.filter((x) => x.afterAction === 2).length,
    donated: rows.filter((x) => x.thawAction === 6 || x.recipientPatId > 0).length,
    transferred: rows.filter((x) => x.thawAction === 1).length,
    remaining,
    rows: [],
  };

  for (const item of rows.slice(0, 10)) {
    const targetPat = item.recipientPatId > 0 ? item.recipientPatId : patId;
    const targetCyc = item.recipientCycId || item.thawCycleId || item.sourceCycId;
    d.rows.push({
      location: item.location,
      freezingStageGrade: item.stageDesc,
      postThaw: resolvePostThaw(item.afterAction),
      fate: resolveThawAction(item.thawAction),
      patientId: targetPat > 0 ? `IVF${targetPat}` : '',
      cycleId: targetCyc,
    });
  }
  return d;
}

function loadEmbryoThaws(
  snap: PatientDbSnapshot,
  patId: number,
  preferred: string,
  outcomes: Map<string, CycleOutcomeMeta>,
  target: ConsentCycleData,
  strict: boolean
) {
  const frozenPool: EmbryoThawInternal[] = [];

  for (const r of [...snap.etGrid]
    .filter((x) => toInt(col(x, 'ETEDAction')) === 2)
    .sort((a, b) => toInt(col(a, 'ETEDID')) - toInt(col(b, 'ETEDID')))) {
    const stage = joinNonEmpty('/', formatD3Cellar(toInt(col(r, 'ETEDCeller'))), formatD3Grade(toInt(col(r, 'ETEDGrade'))));
    frozenPool.push({
      rowId: toInt(col(r, 'ETEDID')),
      sourceCycId: safe(col(r, 'CycID')),
      source: safe(col(r, 'ETEDSource')),
      stageDesc: stage || 'D3',
      location: safe(col(r, 'ETEDLocation')),
      inUse: toBool(col(r, 'ETEDInUse')),
      freezeDate: parseDate(col(r, 'ETEDFrozenDate')),
      thawDate: parseDate(col(r, 'ETEDThawDate')),
      afterAction: toInt(col(r, 'ETEDAfterAction')),
      thawAction: toInt(col(r, 'ETEDThawAction')),
      thawCycleId: cleanThawCycleId(safe(col(r, 'ETEDThawCycleID'))),
      thawDoneBy: safe(col(r, 'ETEDThawProcedureDoneBy')),
      thawMediaId: toInt(col(r, 'ETEDThawMediaUsed')),
      thawProtoId: toInt(col(r, 'ETEDThawProtocolUsed')),
      recipientPatId: toInt(col(r, 'ETEDRecipientET')),
      recipientCycId: cleanThawCycleId(safe(col(r, 'ETEDRecipientCycleET'))),
    });
  }

  for (const r of [...snap.btGrid]
    .filter((x) => toInt(col(x, 'BTBDAction')) === 2)
    .sort((a, b) => toInt(col(a, 'BTBDID')) - toInt(col(b, 'BTBDID')))) {
    const exp = toInt(col(r, 'BTBDCeller'));
    const icm = toInt(col(r, 'BTBDGrade'));
    const te = toInt(col(r, 'BTTEGrade'));
    const blast = `${exp > 0 ? exp : ''}${formatBlastLetter(icm)}${formatBlastLetter(te)}`;
    const recPat = toInt(col(r, 'BTBDRecipientBT'));
    let recCyc = safe(col(r, 'BTBDRecipientCycleBT'));
    if (recCyc === '-1') recCyc = '';
    frozenPool.push({
      rowId: 100000 + toInt(col(r, 'BTBDID')),
      sourceCycId: safe(col(r, 'CycID')),
      source: safe(col(r, 'BTBDSource')),
      stageDesc: blast ? `Blast ${blast}` : 'Blast',
      location: safe(col(r, 'BTBDLocation')),
      inUse: toBool(col(r, 'BTBDInUse')),
      freezeDate: parseDate(col(r, 'BTBDFrozenDate')) || parseDate(col(r, 'BTBDDateOfCreation')),
      thawDate: parseDate(col(r, 'BTBDThawDate')),
      afterAction: toInt(col(r, 'BTBDAfterAction')),
      thawAction: toInt(col(r, 'BTBDThawAction')),
      thawCycleId: cleanThawCycleId(safe(col(r, 'BTBDThawCycleID'))),
      thawDoneBy: safe(col(r, 'BTBDThawProcedureDoneBy')),
      thawMediaId: toInt(col(r, 'BTBDThawMediaUsed')),
      thawProtoId: toInt(col(r, 'BTBDThawProtocolUsed')),
      recipientPatId: recPat > 0 ? recPat : 0,
      recipientCycId: recCyc,
    });
  }

  if (!frozenPool.length) return;
  const remaining = frozenPool.filter((x) => x.inUse && x.afterAction === 0 && x.thawAction === 0).length;

  const grouped = new Map<string, EmbryoThawInternal[]>();
  for (const x of frozenPool) {
    if ((x.afterAction > 0 || x.thawAction > 0) && x.thawCycleId) {
      const k = x.thawCycleId.toLowerCase();
      const arr = grouped.get(k) || [];
      arr.push(x);
      grouped.set(k, arr);
    }
  }

  let batches = Array.from(grouped.entries()).sort((a, b) => {
    const minA = a[1].reduce(
      (m, x) => Math.min(m, (x.thawDate || x.freezeDate)?.getTime() || Number.MAX_SAFE_INTEGER),
      Number.MAX_SAFE_INTEGER
    );
    const minB = b[1].reduce(
      (m, x) => Math.min(m, (x.thawDate || x.freezeDate)?.getTime() || Number.MAX_SAFE_INTEGER),
      Number.MAX_SAFE_INTEGER
    );
    if (minA !== minB) return minA - minB;
    return Math.min(...a[1].map((x) => x.rowId)) - Math.min(...b[1].map((x) => x.rowId));
  });

  if (strict && preferred) {
    const pref = preferred.toLowerCase();
    batches = batches.filter(([k, grp]) => k === pref || grp.some((x) => x.sourceCycId.toLowerCase() === pref));
  }

  if (!batches.length) {
    if (strict && preferred) return;
    const fallbackThawed = frozenPool.filter((x) => x.afterAction > 0 || x.thawAction > 0);
    if (fallbackThawed.length) {
      target.embryoThaw1 = buildEmbryoThawData(fallbackThawed, patId, remaining, outcomes);
    }
    return;
  }

  target.embryoThaw1 = buildEmbryoThawData(batches[0][1], patId, remaining, outcomes);
  if (batches.length > 1) {
    target.embryoThaw2 = buildEmbryoThawData(batches[1][1], patId, remaining, outcomes);
  }
}

async function loadArtLabReport(
  snap: PatientDbSnapshot,
  patId: number,
  satId: number,
  preferred: string,
  outcomes: Map<string, CycleOutcomeMeta>,
  commonMap: Map<number, string>,
  strict: boolean
): Promise<ArtLabReportData | null> {
  const scores = new Map<string, number>();
  const addScore = (cid: string, sc: number) => {
    if (!cid) return;
    const key = cid;
    scores.set(key, (scores.get(key) || 0) + sc);
  };

  for (const cid of snap.ivfCyclesPresent) addScore(cid, 10);
  for (const cid of snap.icsiCyclesPresent) addScore(cid, 10);
  for (const r of snap.etGrid) addScore(safe(col(r, 'CycID')), 4);
  for (const r of snap.btGrid) addScore(safe(col(r, 'CycID')), 4);
  for (const r of snap.retrievals) {
    if (toInt(col(r, 'TotalEggCount')) > 0) addScore(safe(col(r, 'CycID')), 1);
  }
  if (scores.size === 0) return null;

  const ordered = Array.from(scores.keys()).sort((a, b) => {
    const diff = (scores.get(b) || 0) - (scores.get(a) || 0);
    if (diff !== 0) return diff;
    const da = outcomes.get(a.toLowerCase())?.date.getTime() || 0;
    const db = outcomes.get(b.toLowerCase())?.date.getTime() || 0;
    if (db !== da) return db - da;
    return b.localeCompare(a);
  });

  const chosen = pickPreferredOrLatestCycle(preferred, ordered, strict);
  if (!chosen) return null;
  const chosenLower = chosen.toLowerCase();

  const d: ArtLabReportData = {
    cycleId: chosen,
    category: resolveCycleCategory(chosen, outcomes, ''),
    retrievalDate: '',
    retrievedBy: '',
    screenedBy: '',
    oocytesRetrievedSelf: '',
    totalOocytesAllotted: '',
    procedureDone: '',
    ivfMiiTotal: '', ivfMiiDeg: '', ivfMii0Pb: '', ivfMii0Pn: '', ivfMii1Pn: '', ivfMii2Pn: '', ivfMii3Pn: '', ivfMiiCleaved: '',
    ivfMiTotal: '', ivfMiDeg: '', ivfMi0Pb: '', ivfMi0Pn: '', ivfMi1Pn: '', ivfMi2Pn: '', ivfMi3Pn: '', ivfMiCleaved: '',
    ivfGvTotal: '', ivfGvDeg: '', ivfGv0Pb: '', ivfGv0Pn: '', ivfGv1Pn: '', ivfGv2Pn: '', ivfGv3Pn: '', ivfGvCleaved: '',
    ivfDegCount: '',
    icsiMiiTotal: '', icsiMiiDeg: '', icsiMii0Pb: '', icsiMii0Pn: '', icsiMii1Pn: '', icsiMii2Pn: '', icsiMii3Pn: '', icsiMiiCleaved: '',
    icsiMiTotal: '', icsiMiDeg: '', icsiMi0Pb: '', icsiMi0Pn: '', icsiMi1Pn: '', icsiMi2Pn: '', icsiMi3Pn: '', icsiMiCleaved: '',
    icsiGvTotal: '', icsiGvDeg: '', icsiGv0Pb: '', icsiGv0Pn: '', icsiGv1Pn: '', icsiGv2Pn: '', icsiGv3Pn: '', icsiGvCleaved: '',
    icsiDegCount: '',
    ivfEmbryos: '', icsiEmbryos: '', totalEmbryos: '',
    mediaBrand: '', mediaSeries: '', incubatorUsed: '', gas: '',
    d3Date: '', d5Date: '',
    d3Rows: [], d5Rows: [],
    d3Transferred: '', d3Freeze: '', d3Stuck: '', d3KeptForBlast: '', d3Discard: '', d3Donated: '', d3DonatedResearch: '',
    d5Transferred: '', d5Freeze: '', d5Stuck: '', d5Discard: '', d5Donated: '',
    semenFreezeId: '', semenVol: '', semenCount: '', semenTm: '', semenPm: '', semenThawDate: '', semenCycleId: '',
  };

  const retRow = [...snap.retrievals]
    .filter((r) => safe(col(r, 'CycID')).toLowerCase() === chosenLower)
    .sort((a, b) => toInt(col(b, 'CycRID')) - toInt(col(a, 'CycRID')))[0];
  if (retRow) {
    d.retrievalDate = formatDate(parseDate(col(retRow, 'CycDateOfCreation')));
    const totalRetrieved = toInt(col(retRow, 'TotalEggCount'));
    if (totalRetrieved > 0) {
      d.oocytesRetrievedSelf = String(totalRetrieved);
      d.totalOocytesAllotted = String(totalRetrieved);
    }
  }

  const cycDate = outcomes.get(chosenLower)?.date;
  const spDate = cycDate && cycDate.getTime() > 0 ? cycDate : DEFAULT_DATE;

  let ivfRows = snap.ivfRowsByCycle.get(chosenLower);
  if (!ivfRows) {
    ivfRows = filterByPat(
      await fillSp(
        'spIVFExtDRL',
        buildParams('@PatID,@SatID,@CycID,@IVFCycleDate,@QueryIndex', [patId, satId, chosen, spDate, 1])
      ),
      patId
    );
  }
  const ivfRow = [...ivfRows]
    .filter((r) => safe(col(r, 'CycID')).toLowerCase() === chosenLower)
    .sort((a, b) => toInt(col(b, 'IVFIndexID')) - toInt(col(a, 'IVFIndexID')))[0];

  let hasIvf = false;
  if (ivfRow) {
    hasIvf = true;
    d.ivfMiiTotal = intStr(col(ivfRow, 'IVFOIMetaII'));
    d.ivfMiTotal = intStr(col(ivfRow, 'IVFOIMetaI'));
    d.ivfGvTotal = intStr(col(ivfRow, 'IVFOIGV'));
    d.ivfDegCount = intStr(col(ivfRow, 'IVFOIDEG'));
    d.ivfMiiDeg = intStr(col(ivfRow, 'IVFPMetaIIDEG'));
    d.ivfMii0Pb = intStr(col(ivfRow, 'IVFFMetaII0pb'));
    d.ivfMii0Pn = intStr(col(ivfRow, 'IVFFMetaII0PN'));
    d.ivfMii1Pn = intStr(col(ivfRow, 'IVFFMetaII1PN'));
    d.ivfMii2Pn = intStr(col(ivfRow, 'IVFFMetaII2PN'));
    d.ivfMii3Pn = intStr(col(ivfRow, 'IVFFMetaII3PN'));
    d.ivfMiiCleaved = intStr(col(ivfRow, 'IVFFMetaIICleaved'));
    d.ivfMiDeg = intStr(col(ivfRow, 'IVFPMetaIDEG'));
    d.ivfMi0Pb = intStr(col(ivfRow, 'IVFFMetaI0pb'));
    d.ivfMi0Pn = intStr(col(ivfRow, 'IVFFMetaI0PN'));
    d.ivfMi1Pn = intStr(col(ivfRow, 'IVFFMetaI1PN'));
    d.ivfMi2Pn = intStr(col(ivfRow, 'IVFFMetaI2PN'));
    d.ivfMi3Pn = intStr(col(ivfRow, 'IVFFMetaI3PN'));
    d.ivfMiCleaved = intStr(col(ivfRow, 'IVFFMetaICleaved'));
    d.ivfGvDeg = intStr(col(ivfRow, 'IVFPGVDEG'));
    d.ivfGv0Pb = intStr(col(ivfRow, 'IVFFGV0pb'));
    d.ivfGv0Pn = intStr(col(ivfRow, 'IVFFGV0PN'));
    d.ivfGv1Pn = intStr(col(ivfRow, 'IVFFGV1PN'));
    d.ivfGv2Pn = intStr(col(ivfRow, 'IVFFGV2PN'));
    d.ivfGv3Pn = intStr(col(ivfRow, 'IVFFGV3PN'));
    d.ivfGvCleaved = intStr(col(ivfRow, 'IVFFGVCleaved'));
    const totalIvfEmb =
      toInt(col(ivfRow, 'IVFFMetaIICleaved')) +
      toInt(col(ivfRow, 'IVFFMetaICleaved')) +
      toInt(col(ivfRow, 'IVFFGVCleaved'));
    if (totalIvfEmb > 0) d.ivfEmbryos = String(totalIvfEmb);
    d.mediaBrand = lookupCommon(commonMap, toInt(col(ivfRow, 'IVFMediaBrand')));
    d.mediaSeries = lookupCommon(commonMap, toInt(col(ivfRow, 'IVFMediaSeries')));
    d.incubatorUsed = lookupCommon(commonMap, toInt(col(ivfRow, 'IVFIncubatorUsed')));
    d.gas = lookupCommon(commonMap, toInt(col(ivfRow, 'IVFGas')));
  }

  let icsiRows = snap.icsiRowsByCycle.get(chosenLower);
  if (!icsiRows) {
    icsiRows = filterByPat(
      await fillSp(
        'spICSIExtDRL',
        buildParams('@PatID,@SatID,@CycID,@ICSICycleDate,@QueryIndex', [patId, satId, chosen, spDate, 1])
      ),
      patId
    );
  }
  const icsiRow = [...icsiRows]
    .filter((r) => safe(col(r, 'CycID')).toLowerCase() === chosenLower)
    .sort((a, b) => toInt(col(b, 'ICSIIndexID')) - toInt(col(a, 'ICSIIndexID')))[0];

  let hasIcsi = false;
  if (icsiRow) {
    hasIcsi = true;
    d.icsiMiiTotal = intStr(col(icsiRow, 'ICSIOIMetaII'));
    d.icsiMiTotal = intStr(col(icsiRow, 'ICSIOIMetaI'));
    d.icsiGvTotal = intStr(col(icsiRow, 'ICSIOIGV'));
    d.icsiDegCount = intStr(col(icsiRow, 'ICSIOIDEG'));
    d.icsiMiiDeg = intStr(col(icsiRow, 'ICSIPMetaIIDEG'));
    d.icsiMii0Pb = intStr(col(icsiRow, 'ICSIFMetaII0pb'));
    d.icsiMii0Pn = intStr(col(icsiRow, 'ICSIFMetaII0PN'));
    d.icsiMii1Pn = intStr(col(icsiRow, 'ICSIFMetaII1PN'));
    d.icsiMii2Pn = intStr(col(icsiRow, 'ICSIFMetaII2PN'));
    d.icsiMii3Pn = intStr(col(icsiRow, 'ICSIFMetaII3PN'));
    d.icsiMiiCleaved = intStr(col(icsiRow, 'ICSIFMetaIICleaved'));
    d.icsiMiDeg = intStr(col(icsiRow, 'ICSIPMetaIDEG'));
    d.icsiMi0Pb = intStr(col(icsiRow, 'ICSIFMetaI0pb'));
    d.icsiMi0Pn = intStr(col(icsiRow, 'ICSIFMetaI0PN'));
    d.icsiMi1Pn = intStr(col(icsiRow, 'ICSIFMetaI1PN'));
    d.icsiMi2Pn = intStr(col(icsiRow, 'ICSIFMetaI2PN'));
    d.icsiMi3Pn = intStr(col(icsiRow, 'ICSIFMetaI3PN'));
    d.icsiMiCleaved = intStr(col(icsiRow, 'ICSIFMetaICleaved'));
    d.icsiGvDeg = intStr(col(icsiRow, 'ICSIPGVDEG'));
    d.icsiGv0Pb = intStr(col(icsiRow, 'ICSIFGV0pb'));
    d.icsiGv0Pn = intStr(col(icsiRow, 'ICSIFGV0PN'));
    d.icsiGv1Pn = intStr(col(icsiRow, 'ICSIFGV1PN'));
    d.icsiGv2Pn = intStr(col(icsiRow, 'ICSIFGV2PN'));
    d.icsiGv3Pn = intStr(col(icsiRow, 'ICSIFGV3PN'));
    d.icsiGvCleaved = intStr(col(icsiRow, 'ICSIFGVCleaved'));
    const totalIcsiEmb =
      toInt(col(icsiRow, 'ICSIFMetaIICleaved')) +
      toInt(col(icsiRow, 'ICSIFMetaICleaved')) +
      toInt(col(icsiRow, 'ICSIFGVCleaved'));
    if (totalIcsiEmb > 0) d.icsiEmbryos = String(totalIcsiEmb);
    if (!d.mediaBrand) d.mediaBrand = lookupCommon(commonMap, toInt(col(icsiRow, 'ICSIMediaBrand')));
    if (!d.mediaSeries) d.mediaSeries = lookupCommon(commonMap, toInt(col(icsiRow, 'ICSIMediaSeries')));
    if (!d.incubatorUsed) d.incubatorUsed = lookupCommon(commonMap, toInt(col(icsiRow, 'ICSIIncubatorUsed')));
    if (!d.gas) d.gas = lookupCommon(commonMap, toInt(col(icsiRow, 'ICSIGas')));
  }

  const sumEmb = (d.ivfEmbryos ? Number(d.ivfEmbryos) : 0) + (d.icsiEmbryos ? Number(d.icsiEmbryos) : 0);
  if (sumEmb > 0) d.totalEmbryos = String(sumEmb);
  d.procedureDone = hasIvf && hasIcsi ? 'IVF + ICSI' : hasIcsi ? 'ICSI' : hasIvf ? 'IVF' : '';

  const etSum = [...snap.etSummary]
    .filter((r) => safe(col(r, 'CycID')).toLowerCase() === chosenLower)
    .sort((a, b) => toInt(col(b, 'ETEDSID')) - toInt(col(a, 'ETEDSID')))[0];
  if (etSum) {
    d.d3Date = formatDate(parseDate(col(etSum, 'ETDate')));
    d.d3Transferred = intZeroOk(col(etSum, 'ETEDSTransfer'));
    d.d3Freeze = intZeroOk(col(etSum, 'ETEDSFreeze'));
    d.d3KeptForBlast = intZeroOk(col(etSum, 'ETEDSBlastocyst'));
    d.d3Stuck = intZeroOk(col(etSum, 'ETEDSStuck'));
    d.d3Discard = intZeroOk(col(etSum, 'ETEDSDiscard'));
    d.d3Donated = intZeroOk(col(etSum, 'ETEDSDonate'));
    d.d3DonatedResearch = intZeroOk(col(etSum, 'ETEDSDonateResearch'));
  }

  for (const r of [...snap.etGrid]
    .filter((x) => safe(col(x, 'CycID')).toLowerCase() === chosenLower)
    .sort((a, b) => toInt(col(a, 'ETEDID')) - toInt(col(b, 'ETEDID')))
    .slice(0, 17)) {
    d.d3Rows.push({
      source: safe(col(r, 'ETEDSource')),
      col1: formatD3Cellar(toInt(col(r, 'ETEDCeller'))),
      col2: formatD3Grade(toInt(col(r, 'ETEDGrade'))),
      col3: resolveThawAction(toInt(col(r, 'ETEDAction'))),
      col4: safe(col(r, 'ETEDLocation')),
      col5: safe(col(r, 'ETEDRemark')),
      col6: '',
    });
  }

  const btSum = [...snap.btSummary]
    .filter((r) => safe(col(r, 'CycID')).toLowerCase() === chosenLower)
    .sort((a, b) => toInt(col(b, 'BTBDSID')) - toInt(col(a, 'BTBDSID')))[0];
  if (btSum) {
    d.d5Date = formatDate(parseDate(col(btSum, 'BTCycleDate')));
    d.d5Transferred = intZeroOk(col(btSum, 'BTBDSTransfer'));
    d.d5Freeze = intZeroOk(col(btSum, 'BTBDSFreeze'));
    d.d5Stuck = intZeroOk(col(btSum, 'BTBDSStuck'));
    d.d5Discard = intZeroOk(col(btSum, 'BTBDSDiscard'));
    d.d5Donated = intZeroOk(col(btSum, 'BTBDSDonate'));
  }

  for (const r of [...snap.btGrid]
    .filter((x) => safe(col(x, 'CycID')).toLowerCase() === chosenLower)
    .sort((a, b) => toInt(col(a, 'BTBDID')) - toInt(col(b, 'BTBDID')))
    .slice(0, 17)) {
    d.d5Rows.push({
      source: '',
      col1: intStr(col(r, 'BTBDCeller')),
      col2: formatBlastLetter(toInt(col(r, 'BTBDGrade'))),
      col3: formatBlastLetter(toInt(col(r, 'BTTEGrade'))),
      col4: resolveThawAction(toInt(col(r, 'BTBDAction'))),
      col5: safe(col(r, 'BTBDLocation')),
      col6: safe(col(r, 'BTBDRemark')),
    });
  }

  const caRow = [...snap.analysis]
    .filter((r) => safe(col(r, 'CycID')).toLowerCase() === chosenLower)
    .sort((a, b) => toInt(col(b, 'CycAID')) - toInt(col(a, 'CycAID')))[0];
  if (caRow) {
    d.semenFreezeId = safe(col(caRow, 'CycAFreezingId'));
    d.semenVol = decStr(col(caRow, 'CycABVol'));
    d.semenCount = intStr(col(caRow, 'CycABSperms'));
    d.semenTm = intStr(col(caRow, 'CycABMotility'));
    d.semenPm = intStr(col(caRow, 'CycABProgMotility'));
    d.semenThawDate = formatDate(parseDate(col(caRow, 'CycThawDate')));
    d.semenCycleId = chosen;
  }

  return d;
}

async function loadEtNote(
  snap: PatientDbSnapshot,
  patId: number,
  satId: number,
  preferred: string,
  outcomes: Map<string, CycleOutcomeMeta>,
  doctorMap: Map<number, string>,
  strict: boolean
): Promise<EtNoteData | null> {
  const availSet = new Set<string>();
  for (const c of snap.etNoteCyclesPresent) availSet.add(c);
  for (const c of snap.btNoteCyclesPresent) availSet.add(c);
  for (const r of snap.etSummary) {
    const cid = safe(col(r, 'CycID'));
    if (cid) availSet.add(cid);
  }
  for (const r of snap.btSummary) {
    const cid = safe(col(r, 'CycID'));
    if (cid) availSet.add(cid);
  }
  if (availSet.size === 0) return null;

  const ordered = Array.from(availSet).sort((a, b) => {
    const da = outcomes.get(a.toLowerCase())?.date.getTime() || 0;
    const db = outcomes.get(b.toLowerCase())?.date.getTime() || 0;
    if (db !== da) return db - da;
    return b.localeCompare(a);
  });

  const chosen = pickPreferredOrLatestCycle(preferred, ordered, strict);
  if (!chosen) return null;
  const chosenLower = chosen.toLowerCase();

  const d: EtNoteData = {
    cycleId: chosen,
    category: resolveCycleCategory(chosen, outcomes, ''),
    transferDate: '', surgeon: '', embryologist: '', anaesthesia: '', complications: '',
    bimanual: '', uterusPosition: '', tenaculum: '', mockTransfer: '', dilator: '',
    ultrasound: '', catheter: '', difficulty: '', depthCms: '', bloodOnCatheter: '',
    embryoRemaining: '', transferredCount: '', frozenCount: '', comments: '',
    d3Rows: [], d5Rows: [],
  };

  const cycDate = outcomes.get(chosenLower)?.date;
  const spDate = cycDate && cycDate.getTime() > 0 ? cycDate : DEFAULT_DATE;

  let etNoteRows = snap.etNoteRowsByCycle.get(chosenLower);
  if (!etNoteRows) {
    etNoteRows = filterByPat(
      await fillSp(
        'spETTransferNoteExtDRL',
        buildParams('@CycID,@ETCycleDate,@PatID,@SatID,@QueryIndex', [chosen, spDate, patId, satId, 1])
      ),
      patId
    );
  }
  const etr = [...etNoteRows]
    .filter((r) => safe(col(r, 'CycID')).toLowerCase() === chosenLower)
    .sort((a, b) => toInt(col(b, 'ETTNID')) - toInt(col(a, 'ETTNID')))[0];

  let loadedNote = false;
  if (etr) {
    loadedNote = true;
    d.transferDate = formatDate(parseDate(col(etr, 'ETTNDate')));
    d.embryologist = safe(col(etr, 'ETTNEmbryologist'));
    const surgId = toInt(col(etr, 'ETTNSurgeon'));
    d.surgeon = surgId > 0 ? doctorMap.get(surgId) || '' : '';
    const anes = toBool(col(etr, 'ETTNAnesthesia'));
    const anesOther = safe(col(etr, 'ETTNAnesOther'));
    d.anaesthesia = anes ? anesOther || 'Yes' : 'None';
    const comp = toBool(col(etr, 'ETTNComplication'));
    const compNote = safe(col(etr, 'ETTNCompNote'));
    d.complications = comp ? compNote || 'Yes' : 'None';
    d.bimanual = toInt(col(etr, 'ETTNFBE')) === 1 ? 'Yes' : 'No';
    d.uterusPosition = toBool(col(etr, 'ETTNFAV')) ? 'AV' : toBool(col(etr, 'ETTNFRV')) ? 'RV' : toBool(col(etr, 'ETTNFAx')) ? 'AX' : '';
    d.tenaculum = toInt(col(etr, 'ETTNFTR')) === 1 ? 'Yes' : 'No';
    d.mockTransfer = toInt(col(etr, 'ETTNFMTD')) === 1 ? 'Yes' : 'No';
    d.dilator = toInt(col(etr, 'ETTNFDR')) === 1 ? 'Yes' : 'No';
    d.ultrasound = toInt(col(etr, 'ETTNFUG')) === 1 ? 'Yes' : 'No';
    d.catheter = toBool(col(etr, 'ETTNCCCD')) ? 'CCD' : toBool(col(etr, 'ETTNCLaboTech')) ? 'LABOTECT' : toBool(col(etr, 'ETTNCCook')) ? 'COOK' : '';
    d.difficulty = toBool(col(etr, 'ETTNCDSignificant'))
      ? 'Significant'
      : toBool(col(etr, 'ETTNCDModerate'))
      ? 'Moderate'
      : toBool(col(etr, 'ETTNCDSome'))
      ? 'Some'
      : toBool(col(etr, 'ETTNCDNone'))
      ? 'None'
      : '';
    d.depthCms = decStr(col(etr, 'ETTNDepthOfPlacement'));
    const blood = toInt(col(etr, 'ETTNBloodOnCatheter'));
    d.bloodOnCatheter = blood === 0 ? 'None' : blood === 1 ? 'Some' : 'A lot';
    d.embryoRemaining = toInt(col(etr, 'ETTNEmbryoRemaining')) === 1 ? 'Yes' : 'No';
    d.comments = safe(col(etr, 'ETTNComments'));
  }

  if (!loadedNote) {
    let btNoteRows = snap.btNoteRowsByCycle.get(chosenLower);
    if (!btNoteRows) {
      btNoteRows = filterByPat(
        await fillSp(
          'spBTTransferNoteExtDRL',
          buildParams('@CycID,@BTCycleDate,@PatID,@SatID,@QueryIndex', [chosen, spDate, patId, satId, 1])
        ),
        patId
      );
    }
    const btr = [...btNoteRows]
      .filter((r) => safe(col(r, 'CycID')).toLowerCase() === chosenLower)
      .sort((a, b) => toInt(col(b, 'BTTNID')) - toInt(col(a, 'BTTNID')))[0];
    if (btr) {
      d.transferDate = formatDate(parseDate(col(btr, 'BTTNDate')));
      d.embryologist = safe(col(btr, 'BTTNEmbryologist'));
      const surgId = toInt(col(btr, 'BTTNSurgeon'));
      d.surgeon = surgId > 0 ? doctorMap.get(surgId) || '' : '';
      const ao = safe(col(btr, 'BTTNAnesOther'));
      const cn = safe(col(btr, 'BTTNCompNote'));
      d.anaesthesia = toBool(col(btr, 'BTTNAnesthesia')) ? ao || 'Yes' : 'None';
      d.complications = toBool(col(btr, 'BTTNComplication')) ? cn || 'Yes' : 'None';
      d.catheter = toBool(col(btr, 'BTTNCCCD')) ? 'CCD' : toBool(col(btr, 'BTTNCLaboTech')) ? 'LABOTECT' : toBool(col(btr, 'BTTNCCook')) ? 'COOK' : '';
      d.depthCms = decStr(col(btr, 'BTTNDepthOfPlacement'));
      const blood = toInt(col(btr, 'BTTNBloodOnCatheter'));
      d.bloodOnCatheter = blood === 0 ? 'None' : blood === 1 ? 'Some' : 'A lot';
      d.embryoRemaining = toInt(col(btr, 'BTTNEmbryoRemaining')) === 1 ? 'Yes' : 'No';
      d.comments = safe(col(btr, 'BTTNComments'));
    }
  }

  for (const r of [...snap.etGrid]
    .filter(
      (x) =>
        (safe(col(x, 'CycID')).toLowerCase() === chosenLower && toInt(col(x, 'ETEDAction')) === 1) ||
        (safe(col(x, 'ETEDThawCycleID')).toLowerCase() === chosenLower && toInt(col(x, 'ETEDThawAction')) === 1)
    )
    .sort((a, b) => toInt(col(a, 'ETEDID')) - toInt(col(b, 'ETEDID')))
    .slice(0, 6)) {
    const src = safe(col(r, 'ETEDSource'));
    d.d3Rows.push({
      source: src,
      col1: formatD3Cellar(toInt(col(r, 'ETEDCeller'))),
      col2: formatD3Grade(toInt(col(r, 'ETEDGrade'))),
      col3: src,
      col4: safe(col(r, 'ETEDRemark')),
      col5: '',
      col6: '',
    });
  }

  for (const r of [...snap.btGrid]
    .filter(
      (x) =>
        (safe(col(x, 'CycID')).toLowerCase() === chosenLower && toInt(col(x, 'BTBDAction')) === 1) ||
        (safe(col(x, 'BTBDThawCycleID')).toLowerCase() === chosenLower && toInt(col(x, 'BTBDThawAction')) === 1)
    )
    .sort((a, b) => toInt(col(a, 'BTBDID')) - toInt(col(b, 'BTBDID')))
    .slice(0, 6)) {
    const src = safe(col(r, 'BTBDSource'));
    d.d5Rows.push({
      source: src,
      col1: intStr(col(r, 'BTBDCeller')),
      col2: formatBlastLetter(toInt(col(r, 'BTBDGrade'))),
      col3: formatBlastLetter(toInt(col(r, 'BTTEGrade'))),
      col4: src,
      col5: safe(col(r, 'BTBDRemark')),
      col6: '',
    });
  }

  let trCnt = 0;
  let frCnt = 0;
  const etSum = [...snap.etSummary]
    .filter((r) => safe(col(r, 'CycID')).toLowerCase() === chosenLower)
    .sort((a, b) => toInt(col(b, 'ETEDSID')) - toInt(col(a, 'ETEDSID')))[0];
  if (etSum) {
    trCnt += toInt(col(etSum, 'ETEDSTransfer'));
    frCnt += toInt(col(etSum, 'ETEDSFreeze'));
  }
  const btSum = [...snap.btSummary]
    .filter((r) => safe(col(r, 'CycID')).toLowerCase() === chosenLower)
    .sort((a, b) => toInt(col(b, 'BTBDSID')) - toInt(col(a, 'BTBDSID')))[0];
  if (btSum) {
    trCnt += toInt(col(btSum, 'BTBDSTransfer'));
    frCnt += toInt(col(btSum, 'BTBDSFreeze'));
  }
  if (trCnt === 0) trCnt = d.d3Rows.length + d.d5Rows.length;
  if (trCnt > 0) d.transferredCount = String(trCnt);
  if (frCnt > 0) d.frozenCount = String(frCnt);

  return d;
}

async function loadMonitoringChart(
  snap: PatientDbSnapshot,
  patId: number,
  satId: number,
  preferred: string,
  outcomes: Map<string, CycleOutcomeMeta>,
  commonMap: Map<number, string>,
  strict: boolean
): Promise<MonitoringChartData | null> {
  const scores = new Map<string, number>();
  const addScore = (cid: string, sc: number) => {
    if (!cid) return;
    scores.set(cid, (scores.get(cid) || 0) + sc);
  };

  for (const r of snap.remDay) {
    if (
      decStr(col(r, 'CycMCRDFE2')).length > 0 ||
      toInt(col(r, 'CycMCRDFTLeft')) > 0 ||
      toInt(col(r, 'CycMCRDFTRight')) > 0 ||
      Boolean(safe(col(r, 'CycMCRDFEndometrium')))
    ) {
      addScore(safe(col(r, 'CycID')), 3);
    }
  }
  for (const r of snap.history) {
    const cid = safe(col(r, 'CycID'));
    addScore(cid, 1);
    if (
      decStr(col(r, 'CycHHeight')).length > 0 ||
      decStr(col(r, 'CycHWeight')).length > 0 ||
      Boolean(safe(col(r, 'CycHMedSur')))
    ) {
      addScore(cid, 2);
    }
  }
  for (const r of snap.analysis) {
    if (toInt(col(r, 'CycABSperms')) > 0) addScore(safe(col(r, 'CycID')), 2);
  }
  if (scores.size === 0) return null;

  const ordered = Array.from(scores.keys()).sort((a, b) => {
    const diff = (scores.get(b) || 0) - (scores.get(a) || 0);
    if (diff !== 0) return diff;
    const da = outcomes.get(a.toLowerCase())?.date.getTime() || 0;
    const db = outcomes.get(b.toLowerCase())?.date.getTime() || 0;
    if (db !== da) return db - da;
    return b.localeCompare(a);
  });

  const chosen = pickPreferredOrLatestCycle(preferred, ordered, strict);
  if (!chosen) return null;
  const chosenLower = chosen.toLowerCase();

  const d: MonitoringChartData = {
    cycleId: chosen,
    category: resolveCycleCategory(chosen, outcomes, ''),
    chartDate: '', height: '', weight: '', bmi: '', allergies: '', medSurg: '',
    attemptsClinic: '', attemptsElsewhere: '', g: '', p: '', ab: '', ect: '',
    duration: '', lmp: '', diagnosis: '',
    semenAppearance: '', semenVolume: '', semenViscosity: '', semenPh: '',
    semenLiqTime: '', semenFructose: '', semenTotalCount: '', semenTm: '',
    semenPm: '', semenLinearity: '', semenVelocity: '', semenWbc: '', semenRbc: '',
    brandFsh: '', brandHmg: '', brandGnrh: '', brandAntagonist: '', brandHcg: '',
    days: [],
  };

  const hRow = [...snap.history]
    .filter((r) => safe(col(r, 'CycID')).toLowerCase() === chosenLower)
    .sort((a, b) => toInt(col(b, 'CycHID')) - toInt(col(a, 'CycHID')))[0];
  if (hRow) {
    d.chartDate = formatDate(parseDate(col(hRow, 'CycHCurrentDate')));
    d.height = decStr(col(hRow, 'CycHHeight'));
    d.weight = decStr(col(hRow, 'CycHWeight'));
    d.bmi = decStr(col(hRow, 'CycHBMI'));
    const alg = lookupCommon(commonMap, toInt(col(hRow, 'AllergyID')));
    if (alg) d.allergies = alg;
    d.medSurg = safe(col(hRow, 'CycHMedSur'));
    d.attemptsClinic = intZeroOk(col(hRow, 'CycHAttemPrev'));
    d.attemptsElsewhere = intZeroOk(col(hRow, 'CycHAttemEW'));
    d.g = intZeroOk(col(hRow, 'CycHISG'));
    d.p = intZeroOk(col(hRow, 'CycHISP'));
    d.ab = intZeroOk(col(hRow, 'CycHISAb'));
    d.ect = intZeroOk(col(hRow, 'CycHISEct'));
    d.duration = decStr(col(hRow, 'CycHISDuration'));
    d.lmp = formatDate(parseDate(col(hRow, 'CycHHLMP')));
    const diagParts: string[] = [];
    if (toBool(col(hRow, 'CycHIdio'))) diagParts.push('Idiopathic');
    if (toBool(col(hRow, 'CycHIF'))) diagParts.push('Immunologic');
    if (toBool(col(hRow, 'CycHMF'))) diagParts.push('Male Factor');
    if (toBool(col(hRow, 'CycHDOR'))) diagParts.push('DOR');
    if (toBool(col(hRow, 'CycHOvu'))) diagParts.push('Ovulatory');
    if (toBool(col(hRow, 'CycHTF'))) diagParts.push('Tubal');
    if (toBool(col(hRow, 'CycHCF'))) diagParts.push('Cervical');
    if (toBool(col(hRow, 'CycHEndo'))) diagParts.push('Endometriosis');
    const cmt = stripMsoMarkers(safe(col(hRow, 'CycHComments')));
    if (diagParts.length) d.diagnosis = diagParts.join(', ');
    else if (cmt) d.diagnosis = cmt;
  }

  const cdRows = filterByPat(
    await fillSp(
      'spCycMonitoringChartCycleDayExtDRL',
      buildParams('@CycID,@PatID,@SatID,@CycMCCDDate,@QueryIndex', [chosen, patId, satId, DEFAULT_DATE, 1])
    ),
    patId
  );
  const cdRow = [...cdRows]
    .filter((r) => safe(col(r, 'CycID')).toLowerCase() === chosenLower)
    .sort((a, b) => toInt(col(b, 'CycMCCDID')) - toInt(col(a, 'CycMCCDID')))[0];
  if (cdRow) {
    d.brandFsh = nullIfNone(lookupCommon(commonMap, toInt(col(cdRow, 'CycMCCDFSHDrug1'))));
    d.brandHmg = nullIfNone(lookupCommon(commonMap, toInt(col(cdRow, 'CycMCCDHMGDrug1'))));
    d.brandAntagonist = nullIfNone(lookupCommon(commonMap, toInt(col(cdRow, 'CycMCCDAntaDrug1'))));
    d.brandGnrh = nullIfNone(lookupCommon(commonMap, toInt(col(cdRow, 'CycMCCDOthDrug1'))));
  }

  for (const r of [...snap.remDay]
    .filter((x) => {
      if (safe(col(x, 'CycID')).toLowerCase() !== chosenLower) return false;
      const day = toInt(col(x, 'CycMCRDDay'));
      return day >= 1 && day <= 15;
    })
    .sort((a, b) => toInt(col(a, 'CycMCRDDay')) - toInt(col(b, 'CycMCRDDay')))) {
    const day = toInt(col(r, 'CycMCRDDay'));
    const lt = toInt(col(r, 'CycMCRDFTLeft'));
    const rt = toInt(col(r, 'CycMCRDFTRight'));
    const usg = lt > 0 || rt > 0 ? `${rt}/${lt}` : '';
    d.days.push({
      day,
      date: formatShortDayMonth(parseDate(col(r, 'CycMCRDDate'))),
      fsh: decStr(col(r, 'CycMCRDFSHDrug1')),
      hmg: decStr(col(r, 'CycMCRDHMGDrug1')),
      antagonist: decStr(col(r, 'CycMCRDAntaDrug1')),
      clo: decStr(col(r, 'CycMCRDCloDrug1')),
      estrogen: '',
      progesterone: '',
      gnRha: decStr(col(r, 'CycMCRDFGnRHa')),
      e2: decStr(col(r, 'CycMCRDFE2')),
      lh: decStr(col(r, 'CycMCRDFLH')),
      hormoneFsh: decStr(col(r, 'CycMCRDFFSH')),
      prolactin: decStr(col(r, 'CycMCRDFProl')),
      p4: decStr(col(r, 'CycMCRDFProg')),
      hcg: decStr(col(r, 'CycMCRDHCGDose')),
      ultrasoundRL: usg,
      endometrium: safe(col(r, 'CycMCRDFEndometrium')),
    });
  }

  const caRow = [...snap.analysis]
    .filter((r) => safe(col(r, 'CycID')).toLowerCase() === chosenLower)
    .sort((a, b) => toInt(col(b, 'CycAID')) - toInt(col(a, 'CycAID')))[0];
  if (caRow) {
    d.semenAppearance = lookupCommon(commonMap, toInt(col(caRow, 'AppID')));
    d.semenViscosity = lookupCommon(commonMap, toInt(col(caRow, 'ViscoID')));
    d.semenPh = decStr(col(caRow, 'CycApH'));
    d.semenLiqTime = safe(col(caRow, 'CycATimeOfLiq'));
    d.semenFructose = lookupCommon(commonMap, toInt(col(caRow, 'FrucID')));
    d.semenVolume = decStr(col(caRow, 'CycABVol'));
    d.semenTotalCount = intStr(col(caRow, 'CycABSperms'));
    d.semenTm = intStr(col(caRow, 'CycABMotility'));
    d.semenPm = intStr(col(caRow, 'CycABProgMotility'));
    const linRaw = safe(col(caRow, 'CycALin'));
    const linNum = Number(linRaw);
    d.semenLinearity = /^\d+$/.test(linRaw) && linNum > 0 ? lookupCommon(commonMap, linNum) : linRaw;
    d.semenVelocity = intStr(col(caRow, 'CycAVelocity'));
    d.semenWbc = intStr(col(caRow, 'CycABWBC'));
    d.semenRbc = intStr(col(caRow, 'CycABRBC'));
  }

  return d;
}

function loadFollicleMonitoring(
  snap: PatientDbSnapshot,
  preferred: string,
  outcomes: Map<string, CycleOutcomeMeta>,
  strict: boolean
): FollicleMonitoringData | null {
  const counts = new Map<string, number>();
  for (const r of snap.remDay) {
    const lt = toInt(col(r, 'CycMCRDFTLeft'));
    const rt = toInt(col(r, 'CycMCRDFTRight'));
    const endo = safe(col(r, 'CycMCRDFEndometrium'));
    if (lt > 0 || rt > 0 || endo.length > 0) {
      const cid = safe(col(r, 'CycID'));
      if (cid) counts.set(cid, (counts.get(cid) || 0) + (lt > 0 || rt > 0 ? 3 : 1));
    }
  }
  if (counts.size === 0) return null;

  const ordered = Array.from(counts.keys()).sort((a, b) => {
    const diff = (counts.get(b) || 0) - (counts.get(a) || 0);
    if (diff !== 0) return diff;
    const da = outcomes.get(a.toLowerCase())?.date.getTime() || 0;
    const db = outcomes.get(b.toLowerCase())?.date.getTime() || 0;
    if (db !== da) return db - da;
    return b.localeCompare(a);
  });

  const chosen = pickPreferredOrLatestCycle(preferred, ordered, strict);
  if (!chosen) return null;
  const chosenLower = chosen.toLowerCase();

  const d: FollicleMonitoringData = {
    cycleId: chosen,
    category: resolveCycleCategory(chosen, outcomes, ''),
    visits: [],
  };

  for (const r of [...snap.remDay]
    .filter((x) => {
      if (safe(col(x, 'CycID')).toLowerCase() !== chosenLower) return false;
      return (
        toInt(col(x, 'CycMCRDFTLeft')) > 0 ||
        toInt(col(x, 'CycMCRDFTRight')) > 0 ||
        Boolean(safe(col(x, 'CycMCRDFEndometrium')))
      );
    })
    .sort((a, b) => toInt(col(a, 'CycMCRDDay')) - toInt(col(b, 'CycMCRDDay')))
    .slice(0, 6)) {
    const rt = toInt(col(r, 'CycMCRDFTRight'));
    const lt = toInt(col(r, 'CycMCRDFTLeft'));
    const tot = rt + lt;
    d.visits.push({
      date: formatDate(parseDate(col(r, 'CycMCRDDate'))),
      dayOfStim: intStr(col(r, 'CycMCRDDay')),
      rightOvary: rt > 0 ? String(rt) : '',
      leftOvary: lt > 0 ? String(lt) : '',
      totalFollicles: tot > 0 ? String(tot) : '',
      endo: safe(col(r, 'CycMCRDFEndometrium')),
    });
  }

  return d.visits.length > 0 ? d : null;
}

async function loadScheduleSheet(
  snap: PatientDbSnapshot,
  patId: number,
  satId: number,
  outcomes: Map<string, CycleOutcomeMeta>,
  commonMap: Map<number, string>,
  preferred: string,
  strict: boolean
): Promise<ScheduleSheetData | null> {
  if (outcomes.size === 0) return null;

  const sScores = new Map<string, number>();
  const addScore = (cid: string, sc: number) => {
    if (!cid) return;
    const k = cid.toLowerCase();
    sScores.set(k, (sScores.get(k) || 0) + sc);
  };

  for (const r of snap.remDay) addScore(safe(col(r, 'CycID')), 3);
  for (const r of snap.retrievals) addScore(safe(col(r, 'CycID')), 2);
  for (const r of snap.etSummary) addScore(safe(col(r, 'CycID')), 2);
  for (const r of snap.btSummary) addScore(safe(col(r, 'CycID')), 2);
  for (const c of snap.etNoteCyclesPresent) addScore(c, 2);
  for (const r of snap.history) addScore(safe(col(r, 'CycID')), 1);

  const sOrdered = Array.from(outcomes.values())
    .sort((a, b) => {
      const diff = (sScores.get(b.cycId.toLowerCase()) || 0) - (sScores.get(a.cycId.toLowerCase()) || 0);
      if (diff !== 0) return diff;
      return b.date.getTime() - a.date.getTime();
    })
    .map((m) => m.cycId);

  const chosen = pickPreferredOrLatestCycle(preferred, sOrdered, strict);
  if (!chosen) return null;
  const chosenLower = chosen.toLowerCase();

  const s: ScheduleSheetData = {
    lmpDate: '',
    proc: '',
    stimuStartDate: '',
    stimuStopDate: '',
    hcgDateTime: '',
    opDate: '',
    etDate: '',
    bhcgDate: '',
  };

  const meta = outcomes.get(chosenLower);
  if (meta?.bhcgDate) s.bhcgDate = formatDate(meta.bhcgDate);

  const hRow = [...snap.history]
    .filter((r) => safe(col(r, 'CycID')).toLowerCase() === chosenLower)
    .sort((a, b) => toInt(col(b, 'CycHID')) - toInt(col(a, 'CycHID')))[0];
  if (hRow) {
    s.lmpDate = formatDate(parseDate(col(hRow, 'CycHHLMP')));
    s.proc = nullIfNone(lookupCommon(commonMap, toInt(col(hRow, 'StimProtID'))));
  }

  const remDates = snap.remDay.filter((r) => safe(col(r, 'CycID')).toLowerCase() === chosenLower);
  const dList = remDates
    .map((r) => parseDate(col(r, 'CycMCRDDate')))
    .filter((d): d is Date => Boolean(d));
  if (dList.length > 0) {
    const minD = new Date(Math.min(...dList.map((d) => d.getTime())));
    const maxD = new Date(Math.max(...dList.map((d) => d.getTime())));
    s.stimuStartDate = formatDate(minD);
    s.stimuStopDate = formatDate(maxD);
  }
  const hcgList = remDates
    .filter((r) => toBool(col(r, 'CycMCRDHCG')) || Boolean(parseDate(col(r, 'CycMCRDHCGDate'))))
    .map((r) => parseDate(col(r, 'CycMCRDHCGDate')))
    .filter((d): d is Date => Boolean(d));
  if (hcgList.length > 0) {
    const maxH = new Date(Math.max(...hcgList.map((d) => d.getTime())));
    s.hcgDateTime = formatDate(maxH);
  }

  const retRow = [...snap.retrievals]
    .filter((r) => safe(col(r, 'CycID')).toLowerCase() === chosenLower)
    .sort((a, b) => toInt(col(b, 'CycRID')) - toInt(col(a, 'CycRID')))[0];
  if (retRow) s.opDate = formatDate(parseDate(col(retRow, 'CycDateOfCreation')));

  let etNoteRows = snap.etNoteRowsByCycle.get(chosenLower);
  if (!etNoteRows) {
    const spDate = meta && meta.date.getTime() > 0 ? meta.date : DEFAULT_DATE;
    etNoteRows = filterByPat(
      await fillSp(
        'spETTransferNoteExtDRL',
        buildParams('@CycID,@ETCycleDate,@PatID,@SatID,@QueryIndex', [chosen, spDate, patId, satId, 1])
      ),
      patId
    );
  }
  const etr = [...etNoteRows]
    .filter((r) => safe(col(r, 'CycID')).toLowerCase() === chosenLower)
    .sort((a, b) => toInt(col(b, 'ETTNID')) - toInt(col(a, 'ETTNID')))[0];
  if (etr) s.etDate = formatDate(parseDate(col(etr, 'ETTNDate')));

  if (!s.etDate) {
    const etSum = [...snap.etSummary]
      .filter((r) => safe(col(r, 'CycID')).toLowerCase() === chosenLower)
      .sort((a, b) => toInt(col(b, 'ETEDSID')) - toInt(col(a, 'ETEDSID')))[0];
    if (etSum) s.etDate = formatDate(parseDate(col(etSum, 'ETDate')));
  }

  return s;
}

function computeBlastomereCount(data: ConsentCycleData): string {
  if (data.artLabReport?.totalEmbryos) return data.artLabReport.totalEmbryos;
  if (data.etNote?.transferredCount) return data.etNote.transferredCount;
  return '';
}

export async function populateConsentCycleData(params: {
  patId: number;
  satId: number;
  cycleNo?: string;
  strictCycleSelection?: boolean;
}): Promise<ConsentCycleData | null> {
  const { patId, satId } = params;
  if (!patId || patId <= 0 || !isDbConfigured()) return null;

  const data: ConsentCycleData = {
    monitoringChart: null,
    follicleMonitoring: null,
    artLabReport: null,
    etNote: null,
    oocyteFreezing: null,
    oocyteThaw1: null,
    oocyteThaw2: null,
    embryoThaw1: null,
    embryoThaw2: null,
    scheduleSheet: null,
    blastomereEmbryosCount: '',
  };

  try {
    const resolvedSatId = satId > 0 ? satId : 1;
    const [commonMap, doctorMap, outcomes] = await Promise.all([
      loadCommonMasterMap(),
      loadDoctorMap(),
      loadCycleOutcomes(patId, resolvedSatId),
    ]);
    const snap = await loadSnapshot(patId, resolvedSatId, outcomes);

    const preferred = safe(params.cycleNo);
    const strict = Boolean(params.strictCycleSelection && preferred);

    data.oocyteFreezing = loadOocyteFreezing(snap, preferred, outcomes, strict);
    loadOocyteThaws(snap, patId, preferred, outcomes, data, strict);
    loadEmbryoThaws(snap, patId, preferred, outcomes, data, strict);

    const [artLabReport, etNote, monitoringChart, scheduleSheet] = await Promise.all([
      loadArtLabReport(snap, patId, resolvedSatId, preferred, outcomes, commonMap, strict),
      loadEtNote(snap, patId, resolvedSatId, preferred, outcomes, doctorMap, strict),
      loadMonitoringChart(snap, patId, resolvedSatId, preferred, outcomes, commonMap, strict),
      loadScheduleSheet(snap, patId, resolvedSatId, outcomes, commonMap, preferred, strict),
    ]);

    data.artLabReport = artLabReport;
    data.etNote = etNote;
    data.monitoringChart = monitoringChart;
    data.follicleMonitoring = loadFollicleMonitoring(snap, preferred, outcomes, strict);
    data.scheduleSheet = scheduleSheet;
    data.blastomereEmbryosCount = computeBlastomereCount(data);
  } catch {
    // Keep partial data rather than failing PDF generation if a legacy schema table differs.
  }

  return data;
}

export async function loadSavedCyclesForConsent(params: {
  patId: number;
  satId: number;
}): Promise<{ savedCycles: ConsentSavedCycle[]; cycles: Array<{ cycleId: string; id: string; date: unknown; type: string }> }> {
  const { patId, satId } = params;
  const savedCycles: ConsentSavedCycle[] = [];
  const cycles: Array<{ cycleId: string; id: string; date: unknown; type: string }> = [];
  if (!patId || patId <= 0 || !isDbConfigured()) return { savedCycles, cycles };

  const root = consentFormsRoot();
  const resolvedSatId = satId > 0 ? satId : 1;
  const rawItems: Array<{ sortDate: number; item: ConsentSavedCycle }> = [];

  try {
    const [commonMap, outcomes] = await Promise.all([
      loadCommonMasterMap(),
      loadCycleOutcomes(patId, resolvedSatId),
    ]);
    const snap = await loadSnapshot(patId, resolvedSatId, outcomes);

    // 1. Saved IVF cycles (spCycOutCome + per-cycle clinical SP presence)
    const ivfCycles = new Map<string, string>(); // lower -> display casing
    const addIvf = (cid: string) => {
      if (cid && !ivfCycles.has(cid.toLowerCase())) ivfCycles.set(cid.toLowerCase(), cid);
    };
    for (const meta of outcomes.values()) addIvf(meta.cycId);
    for (const r of snap.history) addIvf(safe(col(r, 'CycID')));
    for (const r of snap.oocyteLocations) addIvf(safe(col(r, 'CycID')));
    for (const r of snap.retrievals) addIvf(safe(col(r, 'CycID')));
    for (const r of snap.etSummary) addIvf(safe(col(r, 'CycID')));
    for (const r of snap.btSummary) addIvf(safe(col(r, 'CycID')));

    const toLowerSet = (vals: Iterable<string>) => {
      const s = new Set<string>();
      for (const v of vals) {
        if (v) s.add(v.toLowerCase());
      }
      return s;
    };

    const monCycles = toLowerSet(snap.remDay.map((r) => safe(col(r, 'CycID'))));
    const folCycles = toLowerSet(
      snap.remDay
        .filter((r) => toInt(col(r, 'CycMCRDFTLeft')) > 0 || toInt(col(r, 'CycMCRDFTRight')) > 0)
        .map((r) => safe(col(r, 'CycID')))
    );
    const histCycles = toLowerSet(snap.history.map((r) => safe(col(r, 'CycID'))));

    const labCycles = new Set<string>();
    for (const r of snap.retrievals) {
      if (toInt(col(r, 'TotalEggCount')) > 0 || toBool(col(r, 'CycRIVF')) || toBool(col(r, 'CycRICSI'))) {
        const cid = safe(col(r, 'CycID'));
        if (cid) labCycles.add(cid.toLowerCase());
      }
    }
    for (const r of snap.etGrid) {
      const cid = safe(col(r, 'CycID'));
      if (cid) labCycles.add(cid.toLowerCase());
    }
    for (const r of snap.btGrid) {
      const cid = safe(col(r, 'CycID'));
      if (cid) labCycles.add(cid.toLowerCase());
    }
    for (const cid of snap.ivfCyclesPresent) labCycles.add(cid.toLowerCase());
    for (const cid of snap.icsiCyclesPresent) labCycles.add(cid.toLowerCase());

    const etCycles = new Set<string>();
    for (const r of snap.etSummary) {
      const cid = safe(col(r, 'CycID'));
      if (cid) etCycles.add(cid.toLowerCase());
    }
    for (const r of snap.btSummary) {
      const cid = safe(col(r, 'CycID'));
      if (cid) etCycles.add(cid.toLowerCase());
    }
    for (const cid of snap.etNoteCyclesPresent) etCycles.add(cid.toLowerCase());
    for (const cid of snap.btNoteCyclesPresent) etCycles.add(cid.toLowerCase());

    const oocFreezeCycles = toLowerSet(
      snap.oocyteLocations
        .filter((r) => Boolean(safe(col(r, 'Location'))))
        .map((r) => safe(col(r, 'CycID')))
    );

    const oocThawCycles = toLowerSet(
      snap.oocyteLocations
        .filter((r) => toInt(col(r, 'PostThaw')) > 0 || toInt(col(r, 'ThawAction')) > 0)
        .map((r) => safe(col(r, 'ThawCycleId')) || safe(col(r, 'CycID')))
    );

    const embThawCycles = new Set<string>();
    for (const r of snap.etGrid) {
      if (toInt(col(r, 'ETEDAfterAction')) > 0 || toInt(col(r, 'ETEDThawAction')) > 0) {
        const tc = cleanThawCycleId(safe(col(r, 'ETEDThawCycleID')));
        if (tc) embThawCycles.add(tc.toLowerCase());
      }
    }
    for (const r of snap.btGrid) {
      if (toInt(col(r, 'BTBDAfterAction')) > 0 || toInt(col(r, 'BTBDThawAction')) > 0) {
        const tc = cleanThawCycleId(safe(col(r, 'BTBDThawCycleID')));
        if (tc) embThawCycles.add(tc.toLowerCase());
      }
    }

    for (const [key, cid] of ivfCycles.entries()) {
      const meta = outcomes.get(key);
      const dt = meta?.date || null;
      const cat = meta?.typeDisplay || 'IVF Cycle';

      const hasMon = monCycles.has(key) || histCycles.has(key);
      const hasFol = folCycles.has(key);
      const hasLab = labCycles.has(key);
      const hasEt = etCycles.has(key);
      const hasOf = oocFreezeCycles.has(key);
      const hasOt = oocThawCycles.has(key);
      const hasEtThaw = embThawCycles.has(key);

      const presetId = inferIvfPresetId(cat, hasEt, hasOf, hasOt, hasEtThaw);
      const extra: string[] = [];
      if (hasMon) addExistingForm(extra, root, 'IVF/H. Miscellaneous/1.Monitoring Chart Beige.docx');
      if (hasFol) addExistingForm(extra, root, 'IVF/H. Miscellaneous/2.Follicle Monitoring Sheet Dark Yellow.docx');
      if (hasLab) addExistingForm(extra, root, 'IVF/H. Miscellaneous/3.ART Lab Report Green.docx');
      if (hasEt) addExistingForm(extra, root, 'IVF/H. Miscellaneous/4.Embryo Transfer Note Violet.docx');
      if (hasOt) addExistingForm(extra, root, 'IVF/H. Miscellaneous/5.1st Thaw details of frozen Ooytes Light Yellow.docx');
      if (hasOf) addExistingForm(extra, root, 'IVF/H. Miscellaneous/7.Oocyte freezing sheet Light Green.docx');
      if (hasEtThaw) addExistingForm(extra, root, 'IVF/H. Miscellaneous/8.1st Thaw Details of Frozen Embryos Light Violet.docx');
      if (hasMon || hasLab || hasEt) addExistingForm(extra, root, 'IVF/H. Miscellaneous/SCHEDULE SHEET.docx');

      const dtStr = dt && dt.getTime() > 0 ? formatDateDdMmmYyyy(dt) : '';
      rawItems.push({
        sortDate: dt?.getTime() || 0,
        item: {
          module: 'IVF',
          cycleId: cid,
          cycleDate: dtStr,
          categoryDisplay: cat,
          displayText: `[IVF] ${cid}${dtStr ? ` - ${dtStr}` : ''} (${cat})`,
          presetId,
          extraFormPaths: extra,
        },
      });
    }

    // 2. Saved IUI cycles (spIUIOutCome + spIUIAnalysis)
    const [iuiOutcomesRaw, iuiAnalysesRaw] = await Promise.all([
      fillSp(
        'spIUIOutCome',
        buildParams(
          '@IUIID,@IUIIDOff,@IUIOID,@PatID,@SatID,@IUIODate,@IUIODateOfCreation,@IUIOValue,@IUIONoSac,@IUIOPostIUIDay,@IUIOOutcome,@IUIOPregOpt,@IUIOPregDelOpt,@IUIOPostTreat,@IUIOAdvice,@QueryIndex',
          ['', '', 0, patId, resolvedSatId, DEFAULT_DATE, DEFAULT_DATE, 0, 0, 0, 0, 0, 0, '', '', 1]
        )
      ),
      fillSp(
        'spIUIAnalysis',
        buildParams(
          '@IUIID,@IUIIDOff,@IUIAID,@PatID,@SatID,@IUIAIndication,@IUIACollProb,@IUIAContamination,@IUIASpermID,@IUIAAbstinence,@LabOptID,@MtdID,@IUIADate,@IUIADateOfCreation,@AppID,@ColID,@ViscoID,@IUIANMPH1,@IUIANMPH2,@LiqID,@IUIATimeOfLiq,@IUIAAgglut,@IUIAAntibodies,@FrucID,@IUIALin,@IUIAVelocity,@IUIApH,@IUIABVol,@IUIABSperms,@IUIABMotility,@IUIABProgMotility,@IUIABGrade1,@IUIABGrade2,@IUIABGrade3,@IUIABGrade4,@IUIABWBC,@IUIABRBC,@IUIABECell,@IUIABRCell,@IUIABRecovery,@IUIABHams,@IUIAAVol,@IUIAASperms,@IUIAAMotility,@IUIAAProgMotility,@IUIAAS24Hr,@IUIAAS12Hr,@IUIAType,@IUIALinearity,@QueryIndex,@IUIAFreezingId,@IUIVDate,@IUIAWTU,@IUIThawDate,@IUIAAbnormalForms,@IUIAAbnormalHeads,@IUIAAbnormalMidpieces,@IUIAAbnormalTails,@IUIAExcessCytoplasm,@IUIATZI,@IUIAImpression,@IUIAMicroscopicImage,@IUIAAGrade1,@IUIAAGrade2,@IUIAAGrade3,@IUIAAGrade4,@IUIAMicroscopicImage24,@IUIAMicroscopicImage48',
          [
            '', '', 0, patId, resolvedSatId, 0, 0, 0, 0, 0, 0, 0,
            DEFAULT_DATE, DEFAULT_DATE, 0, 0, 0, 0, 0, 0, '', '', '',
            0, 0, 0, 0, 0, 0, 0, 0, '', '', '', '',
            0, 0, 0, 0, '', 0, 0, 0, 0, 0, 0, 0, 0, '', 1,
            '', DEFAULT_DATE, '', DEFAULT_DATE, 0, 0, 0, 0, 0, 0, '', '',
            '', '', '', '', '', '',
          ]
        )
      ),
    ]);

    const iuiOutcomes = filterByPat(iuiOutcomesRaw, patId);
    const iuiAnalyses = filterByPat(iuiAnalysesRaw, patId);
    const spermByIui = new Map<string, string>();
    for (const ar of [...iuiAnalyses].sort((a, b) => toInt(col(a, 'IUIAID')) - toInt(col(b, 'IUIAID')))) {
      const iid = safe(col(ar, 'IUIID'));
      if (!iid || spermByIui.has(iid.toLowerCase())) continue;
      let rawSp = safe(col(ar, 'IUIASpermID'));
      const spId = Number(rawSp);
      if (/^\d+$/.test(rawSp) && spId > 0) {
        const mapped = lookupCommon(commonMap, spId);
        if (mapped) rawSp = mapped;
      }
      spermByIui.set(iid.toLowerCase(), rawSp);
    }

    const seenIui = new Set<string>();
    for (const r of iuiOutcomes) {
      const iuiId = safe(col(r, 'IUIID'));
      if (!iuiId || seenIui.has(iuiId.toLowerCase())) continue;
      seenIui.add(iuiId.toLowerCase());
      const dt = parseDate(col(r, 'IUIODate'));
      const spermSrc = spermByIui.get(iuiId.toLowerCase()) || '';
      const isDonor = spermSrc.toLowerCase().includes('donor');
      const cat = isDonor ? 'IUI Donor Semen' : 'IUI Husband Semen';
      const forms: string[] = [];
      addExistingForm(
        forms,
        root,
        isDonor ? 'IUI/IUI FORMS/ART ACT 2022 FORM 8 D IUI.docx' : 'IUI/IUI FORMS/ART ACT 2022 FORM 7 SELF IUI.docx'
      );
      const dtStr = dt ? formatDateDdMmmYyyy(dt) : '';
      rawItems.push({
        sortDate: dt?.getTime() || 0,
        item: {
          module: 'IUI',
          cycleId: iuiId,
          cycleDate: dtStr,
          categoryDisplay: cat,
          displayText: `[IUI] ${iuiId}${dtStr ? ` - ${dtStr}` : ''} (${cat})`,
          presetId: '',
          extraFormPaths: forms,
        },
      });
    }
  } catch {
    // keep partial saved cycles
  }

  rawItems.sort((a, b) => {
    if (b.sortDate !== a.sortDate) return b.sortDate - a.sortDate;
    return b.item.cycleId.localeCompare(a.item.cycleId);
  });

  for (const entry of rawItems) {
    savedCycles.push(entry.item);
    if (entry.item.module === 'IVF') {
      cycles.push({
        cycleId: entry.item.cycleId,
        id: entry.item.cycleId,
        date: entry.item.cycleDate,
        type: entry.item.categoryDisplay,
      });
    }
  }

  return { savedCycles, cycles };
}
