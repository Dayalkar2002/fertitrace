import { isDbConfigured } from '@/lib/db/pool';
import { rowNum, rowVal, toInputDate } from '@/lib/db/row';
import { buildParams, executeDML, executeDRL, executeText } from '@/lib/db/spExecutor';
import {
  cleanRichHtmlText,
  createEmptyAnalysis,
  resolveIuiIndicationFlow,
} from '@/lib/iui-flow';
import * as masterService from '@/lib/services-server/master.service';
import { listSpermIdLocations } from '@/lib/services-server/sperm-id-location.service';
import type {
  IuiAnalysisData,
  IuiFollicularMeta,
  IuiFollicularStudyRow,
  IuiFullRecord,
  IuiHsaSourceOption,
  IuiLookupItem,
  IuiLookups,
  IuiOutcomeData,
  IuiProcedureDetailsData,
  IuiUterusOvariesData,
  OutcomeDrugItem,
} from '@/lib/types/iui';

const todayStr = () => new Date().toISOString().slice(0, 10);

function parseDateSafe(value: unknown): Date {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
  const text = String(value ?? '').trim();
  if (!text) return new Date();
  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
}

function asBool(val: unknown): boolean {
  if (val === true || val === 1) return true;
  const t = String(val ?? '').trim().toLowerCase();
  return t === 'true' || t === '1' || t === 'yes';
}

function nullableInt(val: unknown): number | null {
  const t = String(val ?? '').trim();
  if (!t || /^select$/i.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? Math.round(n) : null;
}

function nullableDecimal(val: unknown): number | null {
  const t = String(val ?? '').trim();
  if (!t || /^select$/i.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

function hasSavedFreezingId(id: string | undefined | null): boolean {
  const v = (id ?? '').trim();
  return v !== '' && v !== '0' && !/^select$/i.test(v);
}

// ---------------------------------------------------------------------------
// Demo Mode Store (used only when DB is not configured)
// ---------------------------------------------------------------------------
const demoIuiStore = new Map<string, IuiFullRecord>();
const demoDrugsStore: OutcomeDrugItem[] = [
  { id: 1, drugForm: 'Tab', tradeName: 'Duphaston', stdDose: '10mg', stdDays: 14 },
  { id: 2, drugForm: 'Cap', tradeName: 'Susten', stdDose: '200mg', stdDays: 14 },
  { id: 3, drugForm: 'Tab', tradeName: 'Progynova', stdDose: '2mg', stdDays: 14 },
  { id: 4, drugForm: 'Tab', tradeName: 'Folvite', stdDose: '5mg', stdDays: 30 },
  { id: 5, drugForm: 'Gel', tradeName: 'Crinone', stdDose: '8%', stdDays: 15 },
];

function demoLookups(): IuiLookups {
  return {
    indication: [
      { id: 1, name: 'IUI Single Husband' },
      { id: 2, name: 'IUI Double Husband' },
      { id: 3, name: 'Thaw Husband' },
      { id: 4, name: 'Thaw Double Husband' },
      { id: 5, name: 'Thaw Donor' },
      { id: 6, name: 'Thaw Double Donor' },
      { id: 7, name: 'HSA' },
      { id: 8, name: 'SQA' },
      { id: 9, name: 'FM / TIC' },
    ],
    spermId: [
      { id: 1, name: 'Husband' },
      { id: 2, name: 'Donor' },
    ],
    collProb: [{ id: 1, name: 'No' }, { id: 2, name: 'Spillage' }],
    contamination: [{ id: 1, name: 'No' }, { id: 2, name: 'Yes' }],
    labOperator: [{ id: 1, name: 'Dr. Amit Verma' }, { id: 2, name: 'Dr. Satish Sharma' }],
    method: [{ id: 1, name: 'Swim-Up' }, { id: 2, name: 'Density Gradient' }, { id: 3, name: 'Simple Wash' }],
    appearance: [{ id: 1, name: 'Opalescent' }, { id: 2, name: 'Clear' }],
    colour: [{ id: 1, name: 'Greyish White' }, { id: 2, name: 'Yellowish' }],
    viscosity: [{ id: 1, name: 'Normal' }, { id: 2, name: 'High' }],
    liquefaction: [{ id: 1, name: 'Complete' }, { id: 2, name: 'Incomplete' }],
    fructose: [{ id: 1, name: 'Positive' }, { id: 2, name: 'Negative' }],
    linearity: [{ id: 1, name: 'Grade A' }, { id: 2, name: 'Grade B' }],
    catheter: [{ id: 1, name: 'Gynetics' }, { id: 2, name: 'Wallace' }, { id: 3, name: 'Cook' }],
    doneBy: [{ id: 1, name: 'Dr. Sharma' }, { id: 2, name: 'Dr. Mehta' }],
    finding: [{ id: 1, name: 'Normal' }, { id: 2, name: 'Cervical Stenosis' }],
    termination: [{ id: 1, name: 'Poor Response' }, { id: 2, name: 'OHSS Risk' }, { id: 3, name: 'Patient Request' }],
    iuiMedia: [{ id: 1, name: 'SpermWash' }, { id: 2, name: 'SpermRinse' }, { id: 3, name: "Quinn's Advantage" }],
    centrifugation: [{ id: 1, name: '300 g for 10 min' }, { id: 2, name: '200 g for 10 min' }, { id: 3, name: '400 g for 8 min' }],
  };
}

// ---------------------------------------------------------------------------
// Schema / Master seeding helpers (mirrors CommonUtilities.cs)
// ---------------------------------------------------------------------------
let prepColumnsEnsured = false;

async function ensureIuiPrepColumns(): Promise<void> {
  if (prepColumnsEnsured || !isDbConfigured()) return;
  try {
    await executeText(
      `IF COL_LENGTH('dbo.IUIAnalysis', 'IUIAMediaUsed') IS NULL
         ALTER TABLE dbo.IUIAnalysis ADD IUIAMediaUsed NVARCHAR(100) NULL;
       IF COL_LENGTH('dbo.IUIAnalysis', 'IUIAMediaLotNo') IS NULL
         ALTER TABLE dbo.IUIAnalysis ADD IUIAMediaLotNo NVARCHAR(100) NULL;
       IF COL_LENGTH('dbo.IUIAnalysis', 'IUIAWashes') IS NULL
         ALTER TABLE dbo.IUIAnalysis ADD IUIAWashes NVARCHAR(50) NULL;
       IF COL_LENGTH('dbo.IUIAnalysis', 'IUIACentrifugation') IS NULL
         ALTER TABLE dbo.IUIAnalysis ADD IUIACentrifugation NVARCHAR(100) NULL;
       IF COL_LENGTH('dbo.IUIAnalysis', 'IUIARemarks') IS NULL
         ALTER TABLE dbo.IUIAnalysis ADD IUIARemarks NVARCHAR(500) NULL;
       IF COL_LENGTH('dbo.IUIAnalysis', 'IUIAFinalSuitable') IS NULL
         ALTER TABLE dbo.IUIAnalysis ADD IUIAFinalSuitable NVARCHAR(10) NULL;
       IF COL_LENGTH('dbo.IUIAnalysis', 'IUIAFinalDecidedBy') IS NULL
         ALTER TABLE dbo.IUIAnalysis ADD IUIAFinalDecidedBy NVARCHAR(100) NULL;`,
      []
    );
    await executeText(
      `IF NOT EXISTS (SELECT 1 FROM dbo.CommonMaster WHERE CatID = 34 AND CommName = N'SpermWash')
         INSERT INTO dbo.CommonMaster (CommName, CatID) VALUES (N'SpermWash', 34);
       IF NOT EXISTS (SELECT 1 FROM dbo.CommonMaster WHERE CatID = 34 AND CommName = N'SpermRinse')
         INSERT INTO dbo.CommonMaster (CommName, CatID) VALUES (N'SpermRinse', 34);
       IF NOT EXISTS (SELECT 1 FROM dbo.CommonMaster WHERE CatID = 34 AND CommName = N'Quinn''s Advantage')
         INSERT INTO dbo.CommonMaster (CommName, CatID) VALUES (N'Quinn''s Advantage', 34);
       IF NOT EXISTS (SELECT 1 FROM dbo.CommonMaster WHERE CatID = 35 AND CommName = N'300 g for 10 min')
         INSERT INTO dbo.CommonMaster (CommName, CatID) VALUES (N'300 g for 10 min', 35);
       IF NOT EXISTS (SELECT 1 FROM dbo.CommonMaster WHERE CatID = 35 AND CommName = N'200 g for 10 min')
         INSERT INTO dbo.CommonMaster (CommName, CatID) VALUES (N'200 g for 10 min', 35);
       IF NOT EXISTS (SELECT 1 FROM dbo.CommonMaster WHERE CatID = 35 AND CommName = N'400 g for 8 min')
         INSERT INTO dbo.CommonMaster (CommName, CatID) VALUES (N'400 g for 8 min', 35);`,
      []
    );
    prepColumnsEnsured = true;
  } catch {
    // Non-fatal if DB permissions don't allow ALTER
  }
}

function filterIuiIndication(rows: IuiLookupItem[]): IuiLookupItem[] {
  const seenNorm = new Set<string>();
  const filtered: IuiLookupItem[] = [];
  for (const row of rows) {
    const name = row.name.trim();
    const norm = name.replace(/[\s.+]/g, '').toUpperCase();
    const isCycleOnly = norm === 'IVF' || norm === 'ICSI' || (norm.includes('IVF') && norm.includes('ICSI'));
    if (isCycleOnly) continue;
    if (norm && seenNorm.has(norm)) continue;
    if (norm) seenNorm.add(norm);
    filtered.push(row);
  }
  return filtered;
}

function filterIuiSperm(rows: IuiLookupItem[]): IuiLookupItem[] {
  return rows.filter((row) => {
    const text = row.name.trim();
    if (!text) return false;
    if (/^select$/i.test(text)) return true;
    if (/cryo/i.test(text)) return false;
    const hasDonor = /donor/i.test(text);
    const hasHusb = /husb/i.test(text);
    return (hasDonor && !hasHusb) || (hasHusb && !hasDonor);
  });
}

async function listCat(catId: number): Promise<IuiLookupItem[]> {
  try {
    const rows = await masterService.listCommonMaster(catId);
    return rows.map((r) => ({ id: r.id, name: r.name }));
  } catch {
    return [];
  }
}

export async function getIuiLookups(): Promise<IuiLookups> {
  if (!isDbConfigured()) return demoLookups();
  await ensureIuiPrepColumns();

  const [
    rawIndication,
    rawSpermId,
    collProb,
    contamination,
    labOperator,
    method,
    appearance,
    colour,
    viscosity,
    liquefaction,
    fructose,
    linearity,
    catheter,
    doneBy,
    finding,
    termination,
    iuiMedia,
    centrifugation,
  ] = await Promise.all([
    listCat(23),
    listCat(22),
    listCat(24),
    listCat(27),
    listCat(2),
    listCat(3),
    listCat(4),
    listCat(5),
    listCat(6),
    listCat(7),
    listCat(8),
    listCat(25),
    listCat(9),
    listCat(10),
    listCat(26),
    listCat(11),
    listCat(34),
    listCat(35),
  ]);

  return {
    indication: filterIuiIndication(rawIndication),
    spermId: filterIuiSperm(rawSpermId),
    collProb,
    contamination,
    labOperator,
    method,
    appearance,
    colour,
    viscosity,
    liquefaction,
    fructose,
    linearity,
    catheter,
    doneBy,
    finding,
    termination,
    iuiMedia,
    centrifugation,
  };
}

// ---------------------------------------------------------------------------
// List / Next Cycle No / Lock
// ---------------------------------------------------------------------------
export async function listIuiCycles(patId: number, satId: number, userId = 0): Promise<Record<string, unknown>[]> {
  if (!isDbConfigured()) {
    return Array.from(demoIuiStore.values())
      .filter((r) => !patId || r.patId === patId)
      .map((r) => ({
        IUIID: r.iuiId,
        Indication: r.uterusOvaries.indicationName || 'IUI',
        IUIODateOfCreation: r.iuiDate,
        IUIIDOff: r.iuiIdOff,
        IUIOPostTreat: r.outcome.postTreat,
        IUIOAdvice: r.outcome.advice,
        IUIOID: r.outcome.iuiOId || 1,
        IsLock: r.isLock,
      }));
  }

  try {
    const res = await executeDRL<Record<string, unknown>>(
      'spIUIOutComeExtDRL',
      buildParams('@PatID,@SatID,@QueryIndex,@UserId', [patId, satId, 1, userId])
    );
    return res.recordsets?.[0] || res.recordset || [];
  } catch {
    const res = await executeDRL<Record<string, unknown>>(
      'spGetIUIList',
      [
        { name: '@PatId', value: patId },
        { name: '@SatId', value: satId },
      ]
    );
    return res.recordsets?.[0] || res.recordset || [];
  }
}

export async function getNextIuiCycleNo(patId: number, satId: number): Promise<string> {
  if (!isDbConfigured()) {
    return String(demoIuiStore.size + 1);
  }
  try {
    const res = await executeDRL<Record<string, unknown>>(
      'spIUIOutComeExtDRL',
      buildParams('@PatID,@SatID,@QueryIndex', [patId, satId, 2])
    );
    const row = res.recordset?.[0];
    const firstVal = row ? Object.values(row)[0] : 0;
    const count = Number(firstVal) || 0;
    return String(count + 1);
  } catch {
    return '1';
  }
}

async function generateNewIuiId(patId: number, satId: number): Promise<string> {
  if (!isDbConfigured()) {
    return `IUI${satId}${patId}${demoIuiStore.size + 1}`;
  }
  const nextNo = await getNextIuiCycleNo(patId, satId);
  return `IUI${satId}${patId}${nextNo}`;
}

export async function unlockOrLockIuiCycle(
  patId: number,
  cycleId: string,
  patName: string,
  lock: boolean,
  userId: number
): Promise<void> {
  if (!isDbConfigured()) {
    const rec = demoIuiStore.get(cycleId);
    if (rec) rec.isLock = lock;
    return;
  }
  await executeDML(
    'spUpdateCycle',
    buildParams('@QueryIndex,@Patid,@CycleId,@PatName,@Lock,@Updatedby', [
      lock ? 1 : 2,
      patId,
      cycleId,
      patName,
      lock ? 1 : 0,
      userId,
    ])
  );
}

// ---------------------------------------------------------------------------
// Frozen Sample Date & Sperm Location Helpers
// ---------------------------------------------------------------------------
export async function getIuiSampleFrozenDate(freezingId: string, spermType: string): Promise<string> {
  if (!isDbConfigured() || !hasSavedFreezingId(freezingId)) return '';
  const id = freezingId.trim();
  const isDonor = /donor/i.test(spermType) && !/husb/i.test(spermType);
  const firstSql = isDonor
    ? 'SELECT TOP 1 sdDate AS dt FROM SemenDonor WHERE sdDonorID = @id'
    : 'SELECT TOP 1 CycSSCreationDate AS dt FROM CycSelfSemenFreezing WHERE CycSelfSemenFreezingID = @id';
  const fallbackSql = isDonor
    ? 'SELECT TOP 1 CycSSCreationDate AS dt FROM CycSelfSemenFreezing WHERE CycSelfSemenFreezingID = @id'
    : 'SELECT TOP 1 sdDate AS dt FROM SemenDonor WHERE sdDonorID = @id';

  for (const sql of [firstSql, fallbackSql]) {
    try {
      const res = await executeText<Record<string, unknown>>(sql, [{ name: '@id', value: id }]);
      const raw = res.recordset?.[0]?.dt;
      if (raw) {
        const iso = toInputDate(raw);
        if (iso) return iso;
      }
    } catch {
      // try fallback
    }
  }
  return '';
}

export async function getIuiSpermLocations(input: {
  spermIdText: string;
  semenType: string;
  patId: number;
  satId: number;
  currentIuiId?: string;
  excludeFreezingId?: string;
}) {
  if (!isDbConfigured()) return [];
  const options = await listSpermIdLocations({
    spermId: input.spermIdText,
    semenType: input.semenType,
    patId: input.patId,
    satId: input.satId,
    thawId: input.currentIuiId || 'New',
  });

  // Exclude vials already used by other IUI cycles (mirrors CommonUtilities.ExcludeUsedFrozenLocations)
  const current = (input.currentIuiId || '').trim();
  const currentKey = /^new$/i.test(current) || current === '0' ? '' : current;
  const used = new Set<string>();
  try {
    const res = await executeText<Record<string, unknown>>(
      `SELECT LTRIM(RTRIM(CycSelfSemenFreezingID)) AS UsedId
       FROM CycSelfSemenFreezing
       WHERE LTRIM(RTRIM(ISNULL(IUIThawID, ''))) <> '' AND LTRIM(RTRIM(IUIThawID)) <> @Current
       UNION
       SELECT CAST(sdDonorIDSrno AS varchar(50))
       FROM SemenDonor
       WHERE LTRIM(RTRIM(ISNULL(IUIThawID, ''))) <> '' AND LTRIM(RTRIM(IUIThawID)) <> @Current
       UNION
       SELECT LTRIM(RTRIM(sdDonorID))
       FROM SemenDonor
       WHERE LTRIM(RTRIM(ISNULL(IUIThawID, ''))) <> '' AND LTRIM(RTRIM(ISNULL(sdDonorID, ''))) <> '' AND LTRIM(RTRIM(IUIThawID)) <> @Current
       UNION
       SELECT LTRIM(RTRIM(sdLocation))
       FROM SemenDonor
       WHERE LTRIM(RTRIM(ISNULL(IUIThawID, ''))) <> '' AND LTRIM(RTRIM(ISNULL(sdLocation, ''))) <> '' AND LTRIM(RTRIM(IUIThawID)) <> @Current`,
      [{ name: '@Current', value: currentKey }]
    );
    for (const row of res.recordset || []) {
      const id = rowVal(row, 'UsedId').trim().toLowerCase();
      if (id) used.add(id);
    }
  } catch {
    // ignore
  }

  const otherId = (input.excludeFreezingId || '').trim().toLowerCase();
  return options.filter((opt) => {
    const idLower = opt.id.trim().toLowerCase();
    const locKey = opt.label.split('_')[0]?.trim().toLowerCase() || idLower;
    if (used.has(idLower) || used.has(locKey)) return false;
    if (otherId && (idLower === otherId || locKey === otherId)) return false;
    return true;
  });
}

// ---------------------------------------------------------------------------
// HSA Pre-fill Sources (for SQA)
// ---------------------------------------------------------------------------
export async function getPatientHsaAnalyses(
  patId: number,
  satId: number,
  excludeIuiId = ''
): Promise<IuiHsaSourceOption[]> {
  if (!isDbConfigured() || !patId) return [];
  try {
    const res = await executeText<Record<string, unknown>>(
      `SELECT a.*
       FROM IUIAnalysis a
       INNER JOIN IUIUterusOvaries uo ON uo.IUIID = a.IUIID AND uo.PatID = a.PatID AND uo.SatID = a.SatID
       INNER JOIN CommonMaster cm ON cm.CommID = uo.IUIIndication
       WHERE a.PatID = @PatID AND a.SatID = @SatID AND a.IUIID <> @IUIID
         AND REPLACE(cm.CommName, ' ', '') LIKE 'HSA%'
       ORDER BY a.IUIADate DESC, a.IUIID DESC, a.IUIAID ASC`,
      buildParams('@PatID,@SatID,@IUIID', [patId, satId, excludeIuiId.trim()])
    );
    const seen = new Set<string>();
    const options: IuiHsaSourceOption[] = [];
    for (const row of res.recordset || []) {
      const id = rowVal(row, 'IUIID').trim();
      if (!id || seen.has(id.toLowerCase())) continue;
      seen.add(id.toLowerCase());
      const dateIso = toInputDate(row.IUIADate);
      options.push({
        iuiId: id,
        date: dateIso,
        label: `${dateIso || 'No date'} - ${id}`,
        analysis: mapAnalysisRow(row),
      });
    }
    return options;
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------
// Load Full IUI Record
// ---------------------------------------------------------------------------
function mapAnalysisRow(row: Record<string, unknown>): IuiAnalysisData {
  const base = createEmptyAnalysis(todayStr());
  const freezingId = rowVal(row, 'IUIAFreezingId').trim();
  const cleanedFreezingId = hasSavedFreezingId(freezingId) ? freezingId : '';
  const spermName = rowVal(row, 'Sperm', 'SpermName');
  const isHusband = /husb/i.test(spermName);
  const semenType: 'Fresh' | 'Frozen' =
    isHusband && !cleanedFreezingId ? 'Fresh' : cleanedFreezingId ? 'Frozen' : 'Fresh';

  const norm1 = rowNum(row, 'IUIANMPH1');
  const rawAbn = rowVal(row, 'IUIAAbnormalForms');
  const abnormalForms =
    rawAbn !== '' ? rawAbn : norm1 > 0 ? String(Math.max(0, 100 - norm1)) : '';

  return {
    ...base,
    iuiaId: rowNum(row, 'IUIAID'),
    indicationId: rowNum(row, 'IUIAIndication'),
    indicationName: rowVal(row, 'IndicationName', 'IUIIndicationName'),
    collProbId: rowNum(row, 'IUIACollProb'),
    collProbName: rowVal(row, 'CollProblem', 'CollProbName'),
    contaminationId: rowNum(row, 'IUIAContamination'),
    contaminationName: rowVal(row, 'Contamination', 'IUIAContaminationName'),
    spermId: rowNum(row, 'IUIASpermID'),
    spermName,
    semenType,
    freezingId: cleanedFreezingId,
    frozenDate: '',
    abstinence: rowNum(row, 'IUIAAbstinence'),
    labOptId: rowNum(row, 'LabOptID'),
    labOptName: rowVal(row, 'LabOptName'),
    mtdId: rowNum(row, 'MtdID'),
    mtdName: rowVal(row, 'MtdName'),
    date: toInputDate(row.IUIADate) || todayStr(),
    validTillDate: toInputDate(row.IUIVDate) || todayStr(),
    appId: rowNum(row, 'AppID'),
    colId: rowNum(row, 'ColID'),
    viscoId: rowNum(row, 'ViscoID'),
    normomorphs1: norm1,
    normomorphs2: rowNum(row, 'IUIANMPH2') || 100,
    liqId: rowNum(row, 'LiqID'),
    timeOfLiq: rowVal(row, 'IUIATimeOfLiq'),
    agglutination: rowVal(row, 'IUIAAgglut'),
    antibodies: rowVal(row, 'IUIAAntibodies'),
    frucId: rowNum(row, 'FrucID'),
    linId: rowNum(row, 'IUIALin'),
    linName: rowVal(row, 'Linerity', 'LinName'),
    velocity: rowNum(row, 'IUIAVelocity'),
    ph: rowNum(row, 'IUIApH'),
    bVol: rowNum(row, 'IUIABVol'),
    bSperms: rowNum(row, 'IUIABSperms'),
    bMotility: rowNum(row, 'IUIABMotility'),
    bProgMotility: rowNum(row, 'IUIABProgMotility'),
    bGrade1: rowVal(row, 'IUIABGrade1'),
    bGrade2: rowVal(row, 'IUIABGrade2'),
    bGrade3: rowVal(row, 'IUIABGrade3'),
    bGrade4: rowVal(row, 'IUIABGrade4'),
    bWbc: rowNum(row, 'IUIABWBC'),
    bRbc: rowNum(row, 'IUIABRBC'),
    bECell: rowNum(row, 'IUIABECell'),
    bRCell: rowNum(row, 'IUIABRCell'),
    bRecovery: rowVal(row, 'IUIABRecovery'),
    bHams: asBool(row.IUIABHams),
    aVol: rowNum(row, 'IUIAAVol'),
    aSperms: rowNum(row, 'IUIAASperms'),
    aMotility: rowNum(row, 'IUIAAMotility'),
    aProgMotility: rowNum(row, 'IUIAAProgMotility'),
    aGrade1: rowVal(row, 'IUIAAGrade1'),
    aGrade2: rowVal(row, 'IUIAAGrade2'),
    aGrade3: rowVal(row, 'IUIAAGrade3'),
    aGrade4: rowVal(row, 'IUIAAGrade4'),
    aLinearityId: rowVal(row, 'IUIALinearity') || '0',
    s24Hr: rowNum(row, 'IUIAAS24Hr'),
    s48Hr: rowNum(row, 'IUIAAS12Hr'),
    type: rowVal(row, 'IUIAType') !== '' ? rowNum(row, 'IUIAType') : 2,
    whereToUse: rowVal(row, 'IUIAWTU') || 'IUI',
    abnormalForms,
    abnormalHeads: rowVal(row, 'IUIAAbnormalHeads'),
    abnormalMidpieces: rowVal(row, 'IUIAAbnormalMidpieces'),
    abnormalTails: rowVal(row, 'IUIAAbnormalTails'),
    excessCytoplasm: rowVal(row, 'IUIAExcessCytoplasm'),
    tzi: rowVal(row, 'IUIATZI'),
    impression: rowVal(row, 'IUIAImpression'),
    microscopicImage: rowVal(row, 'IUIAMicroscopicImage'),
    microscopicImage24: rowVal(row, 'IUIAMicroscopicImage24'),
    microscopicImage48: rowVal(row, 'IUIAMicroscopicImage48'),
    mediaUsed: rowVal(row, 'IUIAMediaUsed'),
    mediaLotNo: rowVal(row, 'IUIAMediaLotNo'),
    washes: rowVal(row, 'IUIAWashes') || '1',
    centrifugation: rowVal(row, 'IUIACentrifugation') || '300 g for 10 min',
    finalSuitable: rowVal(row, 'IUIAFinalSuitable') || 'Yes',
    finalDecidedBy: rowVal(row, 'IUIAFinalDecidedBy'),
    remarks: rowVal(row, 'IUIARemarks'),
  };
}

function emptyOutcome(iuiOId = 0): IuiOutcomeData {
  return {
    iuiOId,
    bhcgDate: todayStr(),
    value: 0,
    noOfSac: 0,
    postIuiDay: 0,
    outcome: 2, // Not Known
    pregOpt: 0,
    pregDelOpt: 0,
    postTreat: '',
    advice: '',
  };
}

function emptyUterusOvaries(): IuiUterusOvariesData {
  return {
    iuiUoId: 0,
    uterusNotSeen: false,
    uterusNormal: false,
    uterusEnlargedAvaf: false,
    uterusRf: false,
    uterusRv: false,
    uterineMeasurement: '',
    echoHomogeneous: false,
    echoHeterogeneous: false,
    focalLesion: '',
    endometrialEcho: '',
    indicationId: 0,
    indicationName: '',
    ovarySizeRt: 0,
    ovarySizeLt: 0,
    ovaryEchoPattern: '',
    stimulationType: -1,
    lmp: todayStr(),
    stimRemarks: '',
    noOfDays: 0,
    medication: '',
    findingIdiopathic: false,
    findingEjaculatoryFailure: false,
    findingCervicalMucus: false,
    findingEndometriosis: false,
    findingOvulatoryDysfunction: false,
    findingImmunological: false,
    findingMaleSubfertility: false,
    maleSubfertilityOpt: 0,
    associatedFindings: '',
    findingsIndications: '',
  };
}

function emptyProcedureDetails(): IuiProcedureDetailsData {
  return {
    iuipdId: 0,
    bleeding: false,
    cathId: 0,
    procedure: 0,
    finding: '0',
    doneId: 0,
    remark: '',
  };
}

export async function createBlankIuiRecord(patId: number, satId: number): Promise<IuiFullRecord> {
  const nextNo = await getNextIuiCycleNo(patId, satId);
  const d = todayStr();
  return {
    iuiId: '',
    iuiIdOff: nextNo,
    iuiDate: d,
    patId,
    satId,
    patName: '',
    patHusbName: '',
    isLock: false,
    summaryMode: '0',
    uterusOvaries: emptyUterusOvaries(),
    follicularRows: [],
    follicularMeta: { terminated: false, termId: 0, note: '' },
    analysis1: createEmptyAnalysis(d),
    analysis2: createEmptyAnalysis(d),
    procedureDetails: emptyProcedureDetails(),
    outcome: emptyOutcome(0),
    hsaSources: await getPatientHsaAnalyses(patId, satId, ''),
  };
}

async function runSpSafe(procName: string, paramNames: string, values: unknown[]): Promise<Record<string, unknown>[]> {
  try {
    const res = await executeDRL<Record<string, unknown>>(procName, buildParams(paramNames, values));
    return res.recordsets?.[0] || res.recordset || [];
  } catch {
    return [];
  }
}

export async function loadIuiFullRecord(
  patId: number,
  satId: number,
  iuiId: string,
  iuiOId = 0
): Promise<IuiFullRecord | null> {
  if (!isDbConfigured()) {
    return demoIuiStore.get(iuiId) ?? (await createBlankIuiRecord(patId, satId));
  }

  await ensureIuiPrepColumns();
  const now = new Date();

  const [outcomeRows, uoRows, pdRows, spAnalysisRows, fsRows, hsaSources] = await Promise.all([
    runSpSafe(
      'spIUIOutCome',
      '@IUIID,@IUIIDOff,@IUIOID,@PatID,@SatID,@IUIODate,@IUIODateOfCreation,@IUIOValue,@IUIONoSac,@IUIOPostIUIDay,@IUIOOutcome,@IUIOPregOpt,@IUIOPregDelOpt,@IUIOPostTreat,@IUIOAdvice,@QueryIndex',
      [iuiId, '', iuiOId, patId, satId, now, now, 0, 0, 0, 0, 0, 0, '', '', 2]
    ),
    runSpSafe(
      'spIUIUterusOvaries',
      '@IUIID,@IUIIDOff,@IUIUOID,@IUIUODateOfCreation,@IUINoOfDays,@IUIRemarks,@PatID,@SatID,@IUIUNS,@IUIUN,@IUIUEA,@IUIURf,@IUIURv,@IUIUMeasurement,@IUIUEPHomo,@IUIUEPHetro,@IUIUFocalLesion,@IUIUEchoEndo,@IUIOSizeRt,@IUIOSizeLt,@IUIOEchoPattern,@IUISCH,@IUISGHH,@IUISNC,@IUISCHH,@IUISRH,@IUISNCH,@IUISLMP,@IUISIndication,@IUIFIdeo,@IUIFEF,@IUIFCMH,@IUIFEM,@IUIFOD,@IUIFIL,@IUIFMS,@IUIFMSOpt,@IUIFIndication,@IUIFAF,@IUIOutsideSample,@IUIIndication,@QueryIndex',
      [iuiId, '', 0, now, 0, '', patId, satId, 0, 0, 0, 0, 0, '', 0, 0, '', '', 0, 0, '', 0, 0, 0, 0, 0, 0, now, '', 0, 0, 0, 0, 0, 0, 0, 0, '', '', 0, 0, 2]
    ),
    runSpSafe(
      'spIUIProcedureDetails',
      '@IUIID,@IUIIDOff,@IUIPDID,@IUIPDDateOfCreation,@PatID,@SatID,@IUIPDBleeding,@CathID,@IUIPDProcedure,@IUIPDFinding,@DoneID,@IUIPDRemark,@QueryIndex',
      [iuiId, '', 0, now, patId, satId, 0, 0, 0, '0', 0, '', 2]
    ),
    runSpSafe(
      'spIUIAnalysis',
      '@IUIID,@IUIIDOff,@IUIAID,@PatID,@SatID,@IUIAIndication,@IUIACollProb,@IUIAContamination,@IUIASpermID,@IUIAAbstinence,@LabOptID,@MtdID,@IUIADate,@IUIADateOfCreation,@AppID,@ColID,@ViscoID,@IUIANMPH1,@IUIANMPH2,@LiqID,@IUIATimeOfLiq,@IUIAAgglut,@IUIAAntibodies,@FrucID,@IUIALin,@IUIAVelocity,@IUIApH,@IUIABVol,@IUIABSperms,@IUIABMotility,@IUIABProgMotility,@IUIABGrade1,@IUIABGrade2,@IUIABGrade3,@IUIABGrade4,@IUIABWBC,@IUIABRBC,@IUIABECell,@IUIABRCell,@IUIABRecovery,@IUIABHams,@IUIAAVol,@IUIAASperms,@IUIAAMotility,@IUIAAProgMotility,@IUIAAS24Hr,@IUIAAS12Hr,@IUIAType,@IUIALinearity,@QueryIndex,@IUIAFreezingId,@IUIVDate,@IUIAWTU',
      [
        iuiId, '', 0, patId, satId, 0, 0, 0, 0, 0, 0, 0, now, now, 0, 0, 0, 0, 0, 0, '', '', '', 0, 0, 0, 0,
        0, 0, 0, 0, '', '', '', '', 0, 0, 0, 0, '', 0, 0, 0, 0, 0, 0, 0, 2, '0', 2, '', now, 'IUI',
      ]
    ),
    runSpSafe(
      'spIUIFollicularStudy',
      '@IUIID,@IUIIDOff,@IUIFSID,@PatID,@SatID,@IUIFSDate,@IUIFSDateOfCreation,@IUIFSDay,@IUIFSEndoThickness,@IUIFSCXMucus,@IUIFSLtRd,@IUIFSRtRd,@IUIFSLtOveryFollicle,@IUIFSRtOveryFollicle,@IUIFSRemark,@IUIFSNote,@TermID,@QueryIndex',
      [iuiId, '', 0, patId, satId, now, now, 0, 0, '', '', '', 0, 0, '', '', 0, 2]
    ),
    getPatientHsaAnalyses(patId, satId, iuiId),
  ]);

  // Also fetch direct LEFT JOIN rows for IUIAnalysis (captures Section 7 prep cols, AG1-4, Micro24/48, and prevents INNER JOIN loss)
  let directAnalysisRows: Record<string, unknown>[] = [];
  try {
    const res = await executeText<Record<string, unknown>>(
      `SELECT Anly.*,
              ComMst.CommName AS MtdName,
              ComMst1.CommName AS LabOptName,
              Pat.PatName, Pat.PatHusbName,
              ComSperm.CommName AS Sperm,
              ComColl.CommName AS CollProblem,
              ComContam.CommName AS Contamination,
              ComLin.CommName AS Linerity,
              ComInd.CommName AS IndicationName
       FROM IUIAnalysis Anly
       LEFT JOIN CommonMaster ComMst ON Anly.MtdID = ComMst.CommID
       LEFT JOIN CommonMaster ComMst1 ON Anly.LabOptID = ComMst1.CommID
       LEFT JOIN PatientMaster Pat ON Pat.PatID = Anly.PatID
       LEFT JOIN CommonMaster ComSperm ON Anly.IUIASpermID = ComSperm.CommID
       LEFT JOIN CommonMaster ComColl ON Anly.IUIACollProb = ComColl.CommID
       LEFT JOIN CommonMaster ComContam ON Anly.IUIAContamination = ComContam.CommID
       LEFT JOIN CommonMaster ComLin ON Anly.IUIALinearity = ComLin.CommID
       LEFT JOIN CommonMaster ComInd ON Anly.IUIAIndication = ComInd.CommID
       WHERE Anly.PatID = @PatID AND Anly.SatID = @SatID AND Anly.IUIID = @IUIID
       ORDER BY Anly.IUIADate ASC, Anly.IUIAID ASC`,
      buildParams('@PatID,@SatID,@IUIID', [patId, satId, iuiId])
    );
    directAnalysisRows = res.recordset || [];
  } catch {
    // ignore
  }

  const analysisRows = directAnalysisRows.length >= spAnalysisRows.length ? directAnalysisRows : spAnalysisRows;

  // Lock status
  let isLock = false;
  try {
    const lockRes = await executeDRL<Record<string, unknown>>(
      'GetCycleLock',
      buildParams('@PatID,@CycleID,@QueryIndex', [patId, iuiId, 1])
    );
    isLock = asBool(lockRes.recordset?.[0]?.isLock ?? lockRes.recordset?.[0]?.IsLock);
  } catch {
    isLock = false;
  }

  // Patient name fallback
  let patName = rowVal(analysisRows[0] || {}, 'PatName');
  let patHusbName = rowVal(analysisRows[0] || {}, 'PatHusbName');
  if (!patName) {
    try {
      const pRes = await executeText<Record<string, unknown>>(
        'SELECT TOP 1 PatName, PatHusbName FROM PatientMaster WHERE PatID = @PatID',
        [{ name: '@PatID', value: patId }]
      );
      patName = rowVal(pRes.recordset?.[0] || {}, 'PatName');
      patHusbName = rowVal(pRes.recordset?.[0] || {}, 'PatHusbName');
    } catch {
      // ignore
    }
  }

  // Outcome
  const oRow = outcomeRows[0];
  const outcome: IuiOutcomeData = oRow
    ? {
        iuiOId: rowNum(oRow, 'IUIOID') || iuiOId,
        bhcgDate: toInputDate(oRow.IUIODate) || todayStr(),
        value: rowNum(oRow, 'IUIOValue'),
        noOfSac: rowNum(oRow, 'IUIONoSac'),
        postIuiDay: rowNum(oRow, 'IUIOPostIUIDay'),
        outcome: rowVal(oRow, 'IUIOOutcome') !== '' ? rowNum(oRow, 'IUIOOutcome') : 2,
        pregOpt: rowNum(oRow, 'IUIOPregOpt'),
        pregDelOpt: rowNum(oRow, 'IUIOPregDelOpt'),
        postTreat: cleanRichHtmlText(oRow.IUIOPostTreat),
        advice: cleanRichHtmlText(oRow.IUIOAdvice),
      }
    : emptyOutcome(iuiOId);

  // Uterus & Ovaries
  const uRow = uoRows[0];
  let stimType = -1;
  if (uRow) {
    if (asBool(uRow.IUISCH)) stimType = 0;
    else if (asBool(uRow.IUISGHH)) stimType = 1;
    else if (asBool(uRow.IUISNC)) stimType = 2;
    else if (asBool(uRow.IUISCHH)) stimType = 3;
    else if (asBool(uRow.IUISRH)) stimType = 4;
    else if (asBool(uRow.IUISNCH)) stimType = 5;
  }

  let indicationName = '';
  const indicationId = uRow ? rowNum(uRow, 'IUIIndication') : 0;
  if (indicationId > 0) {
    try {
      const indRes = await executeText<Record<string, unknown>>(
        'SELECT TOP 1 CommName FROM CommonMaster WHERE CommID = @id',
        [{ name: '@id', value: indicationId }]
      );
      indicationName = rowVal(indRes.recordset?.[0] || {}, 'CommName');
    } catch {
      // ignore
    }
  }

  const uterusOvaries: IuiUterusOvariesData = uRow
    ? {
        iuiUoId: rowNum(uRow, 'IUIUOID'),
        uterusNotSeen: asBool(uRow.IUIUNS),
        uterusNormal: asBool(uRow.IUIUN),
        uterusEnlargedAvaf: asBool(uRow.IUIUEA),
        uterusRf: asBool(uRow.IUIURf),
        uterusRv: asBool(uRow.IUIURv),
        uterineMeasurement: rowVal(uRow, 'IUIUMeasurement'),
        echoHomogeneous: asBool(uRow.IUIUEPHomo),
        echoHeterogeneous: asBool(uRow.IUIUEPHetro),
        focalLesion: rowVal(uRow, 'IUIUFocalLesion'),
        endometrialEcho: rowVal(uRow, 'IUIUEchoEndo'),
        indicationId,
        indicationName,
        ovarySizeRt: rowNum(uRow, 'IUIOSizeRt'),
        ovarySizeLt: rowNum(uRow, 'IUIOSizeLt'),
        ovaryEchoPattern: rowVal(uRow, 'IUIOEchoPattern'),
        stimulationType: stimType,
        lmp: toInputDate(uRow.IUISLMP) || todayStr(),
        stimRemarks: rowVal(uRow, 'IUISIndication'),
        noOfDays: rowNum(uRow, 'NoOfDays', 'IUINoOfDays'),
        medication: rowVal(uRow, 'Remarks', 'IUIRemarks'),
        findingIdiopathic: asBool(uRow.IUIFIdeo),
        findingEjaculatoryFailure: asBool(uRow.IUIFEF),
        findingCervicalMucus: asBool(uRow.IUIFCMH),
        findingEndometriosis: asBool(uRow.IUIFEM),
        findingOvulatoryDysfunction: asBool(uRow.IUIFOD),
        findingImmunological: asBool(uRow.IUIFIL),
        findingMaleSubfertility: asBool(uRow.IUIFMS),
        maleSubfertilityOpt: rowNum(uRow, 'IUIFMSOpt'),
        associatedFindings: rowVal(uRow, 'IUIFAF'),
        findingsIndications: rowVal(uRow, 'IUIFIndication'),
      }
    : emptyUterusOvaries();

  // Procedure Details
  const pRow = pdRows[0];
  const procedureDetails: IuiProcedureDetailsData = pRow
    ? {
        iuipdId: rowNum(pRow, 'IUIPDID'),
        bleeding: asBool(pRow.IUIPDBleeding),
        cathId: rowNum(pRow, 'CathID'),
        procedure: rowNum(pRow, 'IUIPDProcedure'),
        finding: rowVal(pRow, 'IUIPDFinding') || '0',
        doneId: rowNum(pRow, 'DoneID'),
        remark: rowVal(pRow, 'IUIPDRemark'),
      }
    : emptyProcedureDetails();

  // Analysis 1 & 2 (enrich with frozen dates)
  const analysis1 = analysisRows[0] ? mapAnalysisRow(analysisRows[0]) : createEmptyAnalysis(todayStr());
  const analysis2 = analysisRows[1] ? mapAnalysisRow(analysisRows[1]) : createEmptyAnalysis(todayStr());

  if (analysis1.freezingId) {
    const spermQuery =
      /husb/i.test(analysis1.spermName) && analysis1.semenType === 'Frozen'
        ? 'Husband Cryo'
        : analysis1.spermName || 'Donor';
    analysis1.frozenDate = await getIuiSampleFrozenDate(analysis1.freezingId, spermQuery);
  }
  if (analysis2.freezingId) {
    const spermQuery =
      /husb/i.test(analysis2.spermName) && analysis2.semenType === 'Frozen'
        ? 'Husband Cryo'
        : analysis2.spermName || 'Donor';
    analysis2.frozenDate = await getIuiSampleFrozenDate(analysis2.freezingId, spermQuery);
  }

  // Follicular Study (deduplicate like RemoveDuplicateFollicularRows)
  const seenFs = new Set<string>();
  const follicularRows: IuiFollicularStudyRow[] = [];
  for (const r of fsRows) {
    const dateIso = toInputDate(r.IUIFSDate) || todayStr();
    const row: IuiFollicularStudyRow = {
      iuifsId: rowNum(r, 'IUIFSID'),
      date: dateIso,
      day: rowNum(r, 'IUIFSDay'),
      endoThickness: rowNum(r, 'IUIFSEndoThickness'),
      cxMucus: rowVal(r, 'IUIFSCXMucus'),
      ltRd: rowVal(r, 'IUIFSLtRd'),
      rtRd: rowVal(r, 'IUIFSRtRd'),
      ltOvaryFollicle: rowNum(r, 'IUIFSLtOveryFollicle'),
      rtOvaryFollicle: rowNum(r, 'IUIFSRtOveryFollicle'),
      remark: rowVal(r, 'IUIFSRemark'),
      flag: rowNum(r, 'IUIFSID') > 0 ? '1' : '0',
    };
    const key = [
      row.date,
      row.day,
      row.endoThickness,
      row.cxMucus,
      row.ltRd,
      row.rtRd,
      row.ltOvaryFollicle,
      row.rtOvaryFollicle,
      row.remark,
    ].join('|');
    if (seenFs.has(key)) continue;
    seenFs.add(key);
    follicularRows.push(row);
  }

  const termId = fsRows[0] ? rowNum(fsRows[0], 'TermID') : 0;
  const fsNote = fsRows[0] ? rowVal(fsRows[0], 'IUIFSNote') : '';
  const follicularMeta: IuiFollicularMeta = {
    terminated: termId > 0 || fsNote.trim().length > 0,
    termId,
    note: fsNote,
  };

  // Summary mode sync (mirrors SyncAnalysisSummaryFromLoadedData)
  const flow = resolveIuiIndicationFlow(indicationName || analysis1.indicationName);
  let summaryMode: 'SQA' | 'HSA' | '0' | '1' = '0';
  if (flow.summaryKey === 'SQA' || analysis1.type === 0) summaryMode = 'SQA';
  else if (flow.summaryKey === 'HSA' || analysis1.type === 1) summaryMode = 'HSA';
  else if (flow.isDouble || analysisRows.length > 1) summaryMode = '1';

  const iuiIdOff =
    rowVal(oRow || {}, 'IUIIDOff') ||
    rowVal(uRow || {}, 'IUIIDOff') ||
    rowVal(analysisRows[0] || {}, 'IUIIDOff') ||
    '1';
  const iuiDate =
    toInputDate(oRow?.IUIODateOfCreation) ||
    toInputDate(uRow?.IUIUODateOfCreation) ||
    toInputDate(analysisRows[0]?.IUIADateOfCreation) ||
    todayStr();

  return {
    iuiId,
    iuiIdOff,
    iuiDate,
    patId,
    satId,
    patName,
    patHusbName,
    isLock,
    summaryMode,
    uterusOvaries,
    follicularRows,
    follicularMeta,
    analysis1,
    analysis2,
    procedureDetails,
    outcome,
    hsaSources,
  };
}

// ---------------------------------------------------------------------------
// Save Helpers (Analysis, Prep, Thaw links, Follicular, Full Record)
// ---------------------------------------------------------------------------
async function saveSingleAnalysis(
  iuiId: string,
  iuiIdOff: string,
  iuiDate: string,
  patId: number,
  satId: number,
  a: IuiAnalysisData,
  queryIndex: number,
  isSecond: boolean,
  lookups: IuiLookups
): Promise<void> {
  // Ensure non-zero master IDs where spIUIAnalysis QueryIndex=2 uses INNER JOIN
  const fallbackId = (val: number, items: IuiLookupItem[]) => (val > 0 ? val : items[0]?.id ?? 0);
  const effectiveIndicationId = fallbackId(a.indicationId, lookups.indication);
  const effectiveCollProbId = fallbackId(a.collProbId, lookups.collProb);
  const effectiveSpermId = fallbackId(a.spermId, lookups.spermId);
  const effectiveLabOptId = fallbackId(a.labOptId, lookups.labOperator);
  const effectiveMtdId = fallbackId(a.mtdId, lookups.method);
  const effectiveLin = a.aLinearityId && a.aLinearityId !== '0' ? a.aLinearityId : String(lookups.linearity[0]?.id ?? '0');

  const freezingIdParam = hasSavedFreezingId(a.freezingId) ? a.freezingId.trim() : '0';
  const aDate = parseDateSafe(a.date || iuiDate);
  const vDate = parseDateSafe(a.validTillDate || a.date || iuiDate);
  const docDate = parseDateSafe(iuiDate);

  const coreParamNames =
    '@IUIID,@IUIIDOff,@IUIAID,@PatID,@SatID,@IUIAIndication,@IUIACollProb,@IUIAContamination,@IUIASpermID,@IUIAAbstinence,@LabOptID,@MtdID,@IUIADate,@IUIADateOfCreation,@AppID,@ColID,@ViscoID,@IUIANMPH1,@IUIANMPH2,@LiqID,@IUIATimeOfLiq,@IUIAAgglut,@IUIAAntibodies,@FrucID,@IUIALin,@IUIAVelocity,@IUIApH,@IUIABVol,@IUIABSperms,@IUIABMotility,@IUIABProgMotility,@IUIABGrade1,@IUIABGrade2,@IUIABGrade3,@IUIABGrade4,@IUIABWBC,@IUIABRBC,@IUIABECell,@IUIABRCell,@IUIABRecovery,@IUIABHams,@IUIAAVol,@IUIAASperms,@IUIAAMotility,@IUIAAProgMotility,@IUIAAS24Hr,@IUIAAS12Hr,@IUIAType,@IUIALinearity,@QueryIndex,@IUIAFreezingId,@IUIVDate,@IUIAWTU,@IUIAAbnormalForms,@IUIAAbnormalHeads,@IUIAAbnormalMidpieces,@IUIAAbnormalTails,@IUIAExcessCytoplasm,@IUIATZI,@IUIAImpression,@IUIAMicroscopicImage';

  const coreValues = [
    iuiId,
    iuiIdOff,
    a.iuiaId || 0,
    patId,
    satId,
    effectiveIndicationId,
    effectiveCollProbId,
    a.contaminationId || 0,
    effectiveSpermId,
    Number(a.abstinence) || 0,
    effectiveLabOptId,
    effectiveMtdId,
    aDate,
    docDate,
    a.appId || 0,
    a.colId || 0,
    a.viscoId || 0,
    Math.round(Number(a.normomorphs1) || 0),
    Math.round(Number(a.normomorphs2) || 0),
    a.liqId || 0,
    a.timeOfLiq || '',
    a.agglutination || '',
    a.antibodies || '',
    a.frucId || 0,
    a.linId || 0,
    Math.round(Number(a.velocity) || 0),
    Number(a.ph) || 0,
    Number(a.bVol) || 0,
    Number(a.bSperms) || 0,
    Math.round(Number(a.bMotility) || 0),
    Math.round(Number(a.bProgMotility) || 0),
    a.bGrade1 || '',
    a.bGrade2 || '',
    a.bGrade3 || '',
    a.bGrade4 || '',
    Math.round(Number(a.bWbc) || 0),
    Math.round(Number(a.bRbc) || 0),
    Math.round(Number(a.bECell) || 0),
    Math.round(Number(a.bRCell) || 0),
    a.bRecovery || '',
    a.bHams ? 1 : 0,
    Number(a.aVol) || 0,
    Math.round(Number(a.aSperms) || 0),
    Math.round(Number(a.aMotility) || 0),
    Math.round(Number(a.aProgMotility) || 0),
    Math.round(Number(a.s24Hr) || 0),
    Math.round(Number(a.s48Hr) || 0),
    a.type ?? 2,
    effectiveLin,
    queryIndex,
    freezingIdParam,
    vDate,
    a.whereToUse || 'IUI',
    isSecond ? null : nullableInt(a.abnormalForms),
    isSecond ? null : nullableInt(a.abnormalHeads),
    isSecond ? null : nullableInt(a.abnormalMidpieces),
    isSecond ? null : nullableInt(a.abnormalTails),
    isSecond ? null : nullableInt(a.excessCytoplasm),
    isSecond ? null : nullableDecimal(a.tzi),
    isSecond ? null : a.impression && a.impression !== '0' ? a.impression : null,
    isSecond ? null : a.microscopicImage || null,
  ];

  const extendedParamNames = `${coreParamNames},@IUIAAGrade1,@IUIAAGrade2,@IUIAAGrade3,@IUIAAGrade4,@IUIAMicroscopicImage24,@IUIAMicroscopicImage48`;
  const extendedValues = [
    ...coreValues,
    a.aGrade1 || null,
    a.aGrade2 || null,
    a.aGrade3 || null,
    a.aGrade4 || null,
    isSecond ? null : a.microscopicImage24 || null,
    isSecond ? null : a.microscopicImage48 || null,
  ];

  try {
    await executeDML('spIUIAnalysis', buildParams(extendedParamNames, extendedValues));
  } catch {
    // Fallback if stored procedure on target DB has not been altered to include AG1-4 / Micro24 / Micro48 params
    await executeDML('spIUIAnalysis', buildParams(coreParamNames, coreValues));
  }

  // Persist Section 7 prep fields + optional columns safely
  try {
    await ensureIuiPrepColumns();
    const idRes = await executeText<Record<string, unknown>>(
      `SELECT IUIAID FROM IUIAnalysis WHERE IUIID = @IUIID AND PatID = @PatID AND SatID = @SatID ORDER BY IUIADate ASC, IUIAID ASC`,
      buildParams('@IUIID,@PatID,@SatID', [iuiId, patId, satId])
    );
    const rows = idRes.recordset || [];
    const targetRow = isSecond ? rows[1] : rows[0];
    const targetId = targetRow ? rowNum(targetRow, 'IUIAID') : a.iuiaId;
    if (targetId > 0) {
      await executeText(
        `UPDATE IUIAnalysis
         SET IUIAMediaUsed = @Media,
             IUIAMediaLotNo = @Lot,
             IUIAWashes = @Washes,
             IUIACentrifugation = @Centrifuge,
             IUIAFinalSuitable = @Suitable,
             IUIAFinalDecidedBy = @DecidedBy,
             IUIARemarks = @Remarks
         WHERE IUIAID = @IUIAID`,
        buildParams('@IUIAID,@Media,@Lot,@Washes,@Centrifuge,@Suitable,@DecidedBy,@Remarks', [
          targetId,
          (a.mediaUsed || '').trim(),
          (a.mediaLotNo || '').trim(),
          (a.washes || '1').trim(),
          (a.centrifugation || '300 g for 10 min').trim(),
          (a.finalSuitable || 'Yes').trim(),
          (a.finalDecidedBy || '').trim(),
          (a.remarks || '').trim(),
        ])
      );
    }
  } catch {
    // non-fatal
  }

  // Update thaw link if frozen vial selected
  if (hasSavedFreezingId(a.freezingId)) {
    const spermQuery =
      /husb/i.test(a.spermName) && a.semenType === 'Frozen'
        ? 'Husband Cryo'
        : a.spermName || 'Donor';
    try {
      await executeDML(
        'updateIUIThawIDToSelfAndDonor',
        buildParams('@SemenType,@IUIID,@Id', [spermQuery, iuiId, a.freezingId.trim()])
      );
    } catch {
      // ignore
    }
    try {
      const isDonor = /donor/i.test(spermQuery) && !/husb/i.test(spermQuery);
      if (isDonor) {
        await executeText(
          `UPDATE SemenDonor SET IUIThawID = @ThawId
           WHERE (sdDonorID = @Key OR sdLocation = @Key OR CAST(sdDonorIDSrno AS varchar(50)) = @Key)
             AND (IUIThawID IS NULL OR LTRIM(RTRIM(IUIThawID)) = '' OR LTRIM(RTRIM(IUIThawID)) = @ThawId)`,
          buildParams('@ThawId,@Key', [iuiId, a.freezingId.trim()])
        );
      } else {
        await executeText(
          `UPDATE CycSelfSemenFreezing SET IUIThawID = @ThawId
           WHERE CycSelfSemenFreezingID = @Key
             AND (IUIThawID IS NULL OR LTRIM(RTRIM(IUIThawID)) = '' OR LTRIM(RTRIM(IUIThawID)) = @ThawId)`,
          buildParams('@ThawId,@Key', [iuiId, a.freezingId.trim()])
        );
      }
    } catch {
      // ignore
    }
  }
}

async function releaseUnselectedThawLinks(iuiId: string, keep1: string, keep2: string): Promise<void> {
  if (!iuiId) return;
  try {
    await executeText(
      `UPDATE SemenDonor SET IUIThawID = NULL
       WHERE IUIThawID = @IUIID AND ISNULL(sdDonorID, '') <> @Keep1 AND ISNULL(sdDonorID, '') <> @Keep2;
       UPDATE CycSelfSemenFreezing SET IUIThawID = NULL
       WHERE IUIThawID = @IUIID AND ISNULL(CycSelfSemenFreezingID, '') <> @Keep1 AND ISNULL(CycSelfSemenFreezingID, '') <> @Keep2;`,
      buildParams('@IUIID,@Keep1,@Keep2', [iuiId.trim(), keep1.trim(), keep2.trim()])
    );
  } catch {
    // ignore
  }
}

function validateIuiBeforeSave(record: IuiFullRecord, flow: ReturnType<typeof resolveIuiIndicationFlow>): string | null {
  if (flow.analysisNeeded && flow.isDouble) {
    const s1 = record.analysis1.spermName || '';
    const s2 = record.analysis2.spermName || '';
    if (s1 && s2 && !/select/i.test(s1) && !/select/i.test(s2)) {
      const h1 = /husb/i.test(s1);
      const h2 = /husb/i.test(s2);
      const d1 = /donor/i.test(s1) && !h1;
      const d2 = /donor/i.test(s2) && !h2;
      if ((h1 && d2) || (d1 && h2)) {
        return 'No mixing of Self and Donor semen in one IUI cycle. Use Self for both analyses, or Donor for both.';
      }
      if (h1 && h2 && record.analysis1.semenType !== record.analysis2.semenType) {
        return 'No mixing of Self Fresh and Self Frozen semen in one IUI cycle. Use Fresh for both analyses, or Frozen for both.';
      }
    }
    const f1 = (record.analysis1.freezingId || '').trim();
    const f2 = (record.analysis2.freezingId || '').trim();
    if (hasSavedFreezingId(f1) && hasSavedFreezingId(f2) && f1.toLowerCase() === f2.toLowerCase()) {
      return `The 1st and 2nd IUI analysis cannot use the same Id (${f1}). Please select a different Id for one of them.`;
    }
  }

  if (hasSavedFreezingId(record.analysis1.freezingId) && record.analysis1.frozenDate) {
    const d1 = record.analysis1.date || record.iuiDate;
    if (d1 && d1 < record.analysis1.frozenDate) {
      return `1st IUI Date (${d1}) cannot be earlier than the sample Frozen Date (${record.analysis1.frozenDate}).`;
    }
  }
  if (flow.isDouble && hasSavedFreezingId(record.analysis2.freezingId) && record.analysis2.frozenDate) {
    const d2 = record.analysis2.date || record.iuiDate;
    if (d2 && d2 < record.analysis2.frozenDate) {
      return `2nd IUI Date (${d2}) cannot be earlier than the sample Frozen Date (${record.analysis2.frozenDate}).`;
    }
  }
  return null;
}

export async function saveIuiFullRecord(
  mode: 'insert' | 'update' | 'delete',
  record: IuiFullRecord
): Promise<{ iuiId: string; message: string }> {
  const patId = Number(record.patId);
  const satId = Number(record.satId);
  const iuiIdOff = (record.iuiIdOff || '').trim() || (await getNextIuiCycleNo(patId, satId));
  const iuiId = mode === 'insert' ? (record.iuiId.trim() || (await generateNewIuiId(patId, satId))) : record.iuiId.trim();

  if (!isDbConfigured()) {
    if (mode === 'delete') {
      demoIuiStore.delete(iuiId);
      return { iuiId, message: 'IUI Deleted Successfully (Demo Mode)' };
    }
    const saved: IuiFullRecord = { ...record, iuiId, iuiIdOff };
    demoIuiStore.set(iuiId, saved);
    return {
      iuiId,
      message: mode === 'insert' ? 'IUI Saved Successfully (Demo Mode)' : 'IUI Updated Successfully (Demo Mode)',
    };
  }

  const lookups = await getIuiLookups();
  const indItem = lookups.indication.find((x) => x.id === Number(record.uterusOvaries.indicationId));
  const indicationName = indItem?.name || record.uterusOvaries.indicationName || '';
  const flow = resolveIuiIndicationFlow(indicationName);

  if (mode !== 'delete') {
    const validationError = validateIuiBeforeSave(record, flow);
    if (validationError) {
      throw new Error(validationError);
    }
  }

  const queryIndex = mode === 'insert' ? 11 : mode === 'update' ? 12 : 13;
  const creationDate = parseDateSafe(record.iuiDate);

  if (mode === 'delete') {
    await releaseUnselectedThawLinks(iuiId, '', '');
    const now = new Date();
    await executeDML(
      'spIUIOutCome',
      buildParams(
        '@IUIID,@IUIIDOff,@IUIOID,@PatID,@SatID,@IUIODate,@IUIODateOfCreation,@IUIOValue,@IUIONoSac,@IUIOPostIUIDay,@IUIOOutcome,@IUIOPregOpt,@IUIOPregDelOpt,@IUIOPostTreat,@IUIOAdvice,@QueryIndex',
        [iuiId, iuiIdOff, record.outcome.iuiOId || 0, patId, satId, now, creationDate, 0, 0, 0, 0, 0, 0, '', '', 13]
      )
    );
    await executeDML(
      'spIUIUterusOvaries',
      buildParams(
        '@IUIID,@IUIIDOff,@IUIUOID,@IUIUODateOfCreation,@IUINoOfDays,@IUIRemarks,@PatID,@SatID,@IUIUNS,@IUIUN,@IUIUEA,@IUIURf,@IUIURv,@IUIUMeasurement,@IUIUEPHomo,@IUIUEPHetro,@IUIUFocalLesion,@IUIUEchoEndo,@IUIOSizeRt,@IUIOSizeLt,@IUIOEchoPattern,@IUISCH,@IUISGHH,@IUISNC,@IUISCHH,@IUISRH,@IUISNCH,@IUISLMP,@IUISIndication,@IUIFIdeo,@IUIFEF,@IUIFCMH,@IUIFEM,@IUIFOD,@IUIFIL,@IUIFMS,@IUIFMSOpt,@IUIFIndication,@IUIFAF,@IUIOutsideSample,@IUIIndication,@QueryIndex',
        [iuiId, iuiIdOff, record.uterusOvaries.iuiUoId || 0, creationDate, 0, '', patId, satId, 0, 0, 0, 0, 0, '', 0, 0, '', '', 0, 0, '', 0, 0, 0, 0, 0, 0, now, '', 0, 0, 0, 0, 0, 0, 0, 0, '', '', 0, 0, 13]
      )
    );
    await executeDML(
      'spIUIProcedureDetails',
      buildParams(
        '@IUIID,@IUIIDOff,@IUIPDID,@IUIPDDateOfCreation,@PatID,@SatID,@IUIPDBleeding,@CathID,@IUIPDProcedure,@IUIPDFinding,@DoneID,@IUIPDRemark,@QueryIndex',
        [iuiId, iuiIdOff, record.procedureDetails.iuipdId || 0, creationDate, patId, satId, 0, 0, 0, '0', 0, '', 13]
      )
    );
    try {
      await executeDML(
        'spIUIAnalysis',
        buildParams(
          '@IUIID,@IUIIDOff,@IUIAID,@PatID,@SatID,@IUIAIndication,@IUIACollProb,@IUIAContamination,@IUIASpermID,@IUIAAbstinence,@LabOptID,@MtdID,@IUIADate,@IUIADateOfCreation,@AppID,@ColID,@ViscoID,@IUIANMPH1,@IUIANMPH2,@LiqID,@IUIATimeOfLiq,@IUIAAgglut,@IUIAAntibodies,@FrucID,@IUIALin,@IUIAVelocity,@IUIApH,@IUIABVol,@IUIABSperms,@IUIABMotility,@IUIABProgMotility,@IUIABGrade1,@IUIABGrade2,@IUIABGrade3,@IUIABGrade4,@IUIABWBC,@IUIABRBC,@IUIABECell,@IUIABRCell,@IUIABRecovery,@IUIABHams,@IUIAAVol,@IUIAASperms,@IUIAAMotility,@IUIAAProgMotility,@IUIAAS24Hr,@IUIAAS12Hr,@IUIAType,@IUIALinearity,@QueryIndex,@IUIAFreezingId,@IUIVDate,@IUIAWTU',
          [iuiId, iuiIdOff, 0, patId, satId, 0, 0, 0, 0, 0, 0, 0, now, creationDate, 0, 0, 0, 0, 0, 0, '', '', '', 0, 0, 0, 0, 0, 0, 0, 0, '', '', '', '', 0, 0, 0, 0, '', 0, 0, 0, 0, 0, 0, 0, 2, '0', 13, '0', now, 'IUI']
        )
      );
    } catch {
      // ignore
    }
    for (const row of record.follicularRows) {
      if (row.iuifsId > 0) {
        await deleteIuiFollicularRow(patId, satId, iuiId, iuiIdOff, row);
      }
    }
    return { iuiId, message: 'IUI Deleted Successfully' };
  }

  // 1. Outcome
  const o = record.outcome;
  await executeDML(
    'spIUIOutCome',
    buildParams(
      '@IUIID,@IUIIDOff,@IUIOID,@PatID,@SatID,@IUIODate,@IUIODateOfCreation,@IUIOValue,@IUIONoSac,@IUIOPostIUIDay,@IUIOOutcome,@IUIOPregOpt,@IUIOPregDelOpt,@IUIOPostTreat,@IUIOAdvice,@QueryIndex',
      [
        iuiId,
        iuiIdOff,
        o.iuiOId || 0,
        patId,
        satId,
        parseDateSafe(o.bhcgDate),
        creationDate,
        Number(o.value) || 0,
        Number(o.noOfSac) || 0,
        Number(o.postIuiDay) || 0,
        Number(o.outcome) ?? 2,
        Number(o.pregOpt) || 0,
        Number(o.pregDelOpt) || 0,
        o.postTreat || '',
        o.advice || '',
        queryIndex,
      ]
    )
  );

  // 2. Uterus & Ovaries
  const u = record.uterusOvaries;
  await executeDML(
    'spIUIUterusOvaries',
    buildParams(
      '@IUIID,@IUIIDOff,@IUIUOID,@IUIUODateOfCreation,@IUINoOfDays,@IUIRemarks,@PatID,@SatID,@IUIUNS,@IUIUN,@IUIUEA,@IUIURf,@IUIURv,@IUIUMeasurement,@IUIUEPHomo,@IUIUEPHetro,@IUIUFocalLesion,@IUIUEchoEndo,@IUIOSizeRt,@IUIOSizeLt,@IUIOEchoPattern,@IUISCH,@IUISGHH,@IUISNC,@IUISCHH,@IUISRH,@IUISNCH,@IUISLMP,@IUISIndication,@IUIFIdeo,@IUIFEF,@IUIFCMH,@IUIFEM,@IUIFOD,@IUIFIL,@IUIFMS,@IUIFMSOpt,@IUIFIndication,@IUIFAF,@IUIOutsideSample,@IUIIndication,@QueryIndex',
      [
        iuiId,
        iuiIdOff,
        u.iuiUoId || 0,
        creationDate,
        Number(u.noOfDays) || 0,
        (u.medication || '').trim(),
        patId,
        satId,
        u.uterusNotSeen ? 1 : 0,
        u.uterusNormal ? 1 : 0,
        u.uterusEnlargedAvaf ? 1 : 0,
        u.uterusRf ? 1 : 0,
        u.uterusRv ? 1 : 0,
        (u.uterineMeasurement || '').trim(),
        u.echoHomogeneous ? 1 : 0,
        u.echoHeterogeneous ? 1 : 0,
        (u.focalLesion || '').trim(),
        (u.endometrialEcho || '').trim(),
        Number(u.ovarySizeRt) || 0,
        Number(u.ovarySizeLt) || 0,
        (u.ovaryEchoPattern || '').trim(),
        u.stimulationType === 0 ? 1 : 0,
        u.stimulationType === 1 ? 1 : 0,
        u.stimulationType === 2 ? 1 : 0,
        u.stimulationType === 3 ? 1 : 0,
        u.stimulationType === 4 ? 1 : 0,
        u.stimulationType === 5 ? 1 : 0,
        parseDateSafe(u.lmp),
        (u.stimRemarks || '').trim().replace(/\+/g, '&'),
        u.findingIdiopathic ? 1 : 0,
        u.findingEjaculatoryFailure ? 1 : 0,
        u.findingCervicalMucus ? 1 : 0,
        u.findingEndometriosis ? 1 : 0,
        u.findingOvulatoryDysfunction ? 1 : 0,
        u.findingImmunological ? 1 : 0,
        u.findingMaleSubfertility ? 1 : 0,
        Number(u.maleSubfertilityOpt) || 0,
        u.findingsIndications || '',
        u.associatedFindings || '',
        0,
        Number(u.indicationId) || 0,
        queryIndex,
      ]
    )
  );

  // 3. Procedure Details
  const pd = record.procedureDetails;
  await executeDML(
    'spIUIProcedureDetails',
    buildParams(
      '@IUIID,@IUIIDOff,@IUIPDID,@IUIPDDateOfCreation,@PatID,@SatID,@IUIPDBleeding,@CathID,@IUIPDProcedure,@IUIPDFinding,@DoneID,@IUIPDRemark,@QueryIndex',
      [
        iuiId,
        iuiIdOff,
        pd.iuipdId || 0,
        creationDate,
        patId,
        satId,
        pd.bleeding ? 1 : 0,
        Number(pd.cathId) || 0,
        Number(pd.procedure) || 0,
        pd.finding || '0',
        Number(pd.doneId) || 0,
        pd.remark || '',
        queryIndex,
      ]
    )
  );

  // 4. Analysis 1 & 2
  const isDouble = flow.isDouble || record.summaryMode === '1';
  if (flow.analysisNeeded) {
    const q1 = mode === 'insert' || !record.analysis1.iuiaId ? 11 : 12;
    await saveSingleAnalysis(iuiId, iuiIdOff, record.iuiDate, patId, satId, record.analysis1, q1, false, lookups);
    if (isDouble) {
      const q2 = mode === 'insert' || !record.analysis2.iuiaId ? 11 : 12;
      await saveSingleAnalysis(iuiId, iuiIdOff, record.iuiDate, patId, satId, record.analysis2, q2, true, lookups);
    }
    await releaseUnselectedThawLinks(
      iuiId,
      record.analysis1.freezingId || '',
      isDouble ? record.analysis2.freezingId || '' : ''
    );
  }

  // 5. Follicular Study rows
  const metaTermId = record.follicularMeta.terminated ? Number(record.follicularMeta.termId) || 0 : 0;
  const metaNote = (record.follicularMeta.note || '').trim();
  for (const row of record.follicularRows) {
    const fsQi = row.iuifsId > 0 ? 12 : 11;
    await executeDML(
      'spIUIFollicularStudy',
      buildParams(
        '@IUIID,@IUIIDOff,@IUIFSID,@PatID,@SatID,@IUIFSDate,@IUIFSDateOfCreation,@IUIFSDay,@IUIFSEndoThickness,@IUIFSCXMucus,@IUIFSLtRd,@IUIFSRtRd,@IUIFSLtOveryFollicle,@IUIFSRtOveryFollicle,@IUIFSRemark,@IUIFSNote,@TermID,@QueryIndex',
        [
          iuiId,
          iuiIdOff,
          row.iuifsId || 0,
          patId,
          satId,
          parseDateSafe(row.date),
          creationDate,
          Math.round(Number(row.day) || 0),
          Number(row.endoThickness) || 0,
          (row.cxMucus || '').trim(),
          row.ltRd || '',
          row.rtRd || '',
          Number(row.ltOvaryFollicle) || 0,
          Number(row.rtOvaryFollicle) || 0,
          row.remark || '',
          metaNote,
          metaTermId,
          fsQi,
        ]
      )
    );
  }

  return {
    iuiId,
    message: mode === 'insert' ? 'IUI Saved Successfully' : 'IUI Updated Successfully',
  };
}

export async function saveIuiAnalysisOnly(payload: {
  iuiId: string;
  iuiIdOff: string;
  iuiDate: string;
  patId: number;
  satId: number;
  isSecond: boolean;
  analysis: IuiAnalysisData;
}): Promise<void> {
  if (!isDbConfigured()) {
    const existing = demoIuiStore.get(payload.iuiId);
    if (existing) {
      if (payload.isSecond) existing.analysis2 = payload.analysis;
      else existing.analysis1 = payload.analysis;
    }
    return;
  }
  const lookups = await getIuiLookups();
  const q = payload.analysis.iuiaId > 0 ? 12 : 11;
  await saveSingleAnalysis(
    payload.iuiId,
    payload.iuiIdOff,
    payload.iuiDate,
    payload.patId,
    payload.satId,
    payload.analysis,
    q,
    payload.isSecond,
    lookups
  );
}

export async function deleteIuiFollicularRow(
  patId: number,
  satId: number,
  iuiId: string,
  iuiIdOff: string,
  row: IuiFollicularStudyRow
): Promise<void> {
  if (!isDbConfigured() || !row.iuifsId) return;
  await executeDML(
    'spIUIFollicularStudy',
    buildParams(
      '@IUIID,@IUIIDOff,@IUIFSID,@PatID,@SatID,@IUIFSDate,@IUIFSDateOfCreation,@IUIFSDay,@IUIFSEndoThickness,@IUIFSCXMucus,@IUIFSLtRd,@IUIFSRtRd,@IUIFSLtOveryFollicle,@IUIFSRtOveryFollicle,@IUIFSRemark,@IUIFSNote,@TermID,@QueryIndex',
      [
        iuiId,
        iuiIdOff,
        row.iuifsId,
        patId,
        satId,
        parseDateSafe(row.date),
        new Date(),
        Math.round(Number(row.day) || 0),
        Number(row.endoThickness) || 0,
        row.cxMucus || '',
        row.ltRd || '',
        row.rtRd || '',
        Number(row.ltOvaryFollicle) || 0,
        Number(row.rtOvaryFollicle) || 0,
        row.remark || '',
        '',
        0,
        13,
      ]
    )
  );
}

// ---------------------------------------------------------------------------
// OutCome Drug Master (Add Prescription Modal)
// ---------------------------------------------------------------------------
export async function listOutcomeDrugs(): Promise<OutcomeDrugItem[]> {
  if (!isDbConfigured()) return demoDrugsStore;
  try {
    const res = await executeDRL<Record<string, unknown>>(
      'spOutComeDrugMaster',
      buildParams(
        '@OCDrugID,@OCDrugTradeName,@OCDrugForm,@OCDrugStdDose,@OCDrugStdDays,@OCDateOfCreation,@QueryIndex',
        [0, '', '', '', 0, new Date(), 1]
      )
    );
    return (res.recordset || []).map((r) => ({
      id: rowNum(r, 'OCDrugID'),
      drugForm: rowVal(r, 'OCDrugForm'),
      tradeName: rowVal(r, 'OCDrugTradeName'),
      stdDose: rowVal(r, 'OCDrugStdDose'),
      stdDays: rowNum(r, 'OCDrugStdDays'),
    }));
  } catch {
    return [];
  }
}

export async function saveOutcomeDrug(
  action: 'insert' | 'update' | 'delete',
  item: Partial<OutcomeDrugItem>
): Promise<OutcomeDrugItem[]> {
  if (!isDbConfigured()) {
    if (action === 'insert') {
      const nextId = demoDrugsStore.reduce((m, x) => Math.max(m, x.id), 0) + 1;
      demoDrugsStore.push({
        id: nextId,
        drugForm: item.drugForm || 'Tab',
        tradeName: item.tradeName || '',
        stdDose: item.stdDose || '',
        stdDays: Number(item.stdDays) || 14,
      });
    } else if (action === 'update') {
      const idx = demoDrugsStore.findIndex((x) => x.id === item.id);
      if (idx >= 0) {
        demoDrugsStore[idx] = { ...demoDrugsStore[idx], ...item, id: demoDrugsStore[idx].id };
      }
    } else if (action === 'delete') {
      const idx = demoDrugsStore.findIndex((x) => x.id === item.id);
      if (idx >= 0) demoDrugsStore.splice(idx, 1);
    }
    return demoDrugsStore;
  }

  const queryIndex = action === 'insert' ? 11 : action === 'update' ? 12 : 13;
  await executeDML(
    'spOutComeDrugMaster',
    buildParams(
      '@OCDrugID,@OCDrugTradeName,@OCDrugForm,@OCDrugStdDose,@OCDrugStdDays,@OCDateOfCreation,@QueryIndex',
      [
        Number(item.id) || 0,
        (item.tradeName || '').trim(),
        (item.drugForm || '').trim(),
        (item.stdDose || '').trim(),
        Number(item.stdDays) || 0,
        new Date(),
        queryIndex,
      ]
    )
  );
  return listOutcomeDrugs();
}
