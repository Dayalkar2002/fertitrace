import { buildParams, executeDRL, executeText } from '@/lib/db/spExecutor';
import { formatSmartDate, rowVal } from '@/lib/db/row';
import { isDbConfigured } from '@/lib/db/pool';
import type {
  DonorLabOption,
  PassbookKind,
  PicturesCycleOption,
  QrPatientOption,
  ReportRow,
  SemenFreezeOption,
  SemenSelfFreezeResult,
  SemenSelfSampleRow,
  SemenValidTillResult,
  SemenValidTillRow,
  StatisticsCycleRow,
  StatisticsKind,
  StatisticsRatioRow,
  StatisticsResult,
  ValidTillStatus,
} from '@/lib/types/reports';

function rowsFrom<T = ReportRow>(res: { recordsets?: unknown[]; recordset?: unknown }): T[] {
  const set = (res.recordsets?.[0] ?? res.recordset) as T[] | undefined;
  return Array.isArray(set) ? set.map((r) => ({ ...(r as object) }) as T) : [];
}

function normalizeCycleType(raw: string): string {
  const t = (raw || '').trim();
  if (!t) return '';
  const u = t.toUpperCase();
  if (u === '0' || u.includes('OP+ET')) return 'OP+ET';
  if (u === '1' || u === 'FET') return 'FET';
  if (u === '2' || u === 'OF') return 'Frozen Oocyte';
  if (u === '3' || u === 'THO') return 'Thaw Oocyte + ET';
  if (u === '4' || u === 'ER') return 'Embryo Recipient';
  if (u === '5' || u === 'OD') return 'Oocyte Donor';
  if (u === '6' || u === 'OR') return 'Oocyte Recipient';
  return t;
}

const MONTH_ABBR: Record<string, number> = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  oct: 9,
  nov: 10,
  dec: 11,
};

function makeValidSqlDate(year: number, monthIndex: number, day: number): Date | null {
  if (year < 1753 || year > 9999 || monthIndex < 0 || monthIndex > 11 || day < 1 || day > 31) {
    return null;
  }
  const dt = new Date(Date.UTC(year, monthIndex, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== monthIndex ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  return dt;
}

function toSqlDateInput(dateStr: string | undefined, fallback: Date): Date {
  const raw = (dateStr || '').trim();
  if (!raw) return fallback;

  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(raw);
  if (iso) {
    const dt = makeValidSqlDate(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
    if (dt) return dt;
  }

  const dMmmY = /^(\d{1,2})[\/\- ]+([A-Za-z]{3,})[\/\- ]+(\d{4})/.exec(raw);
  if (dMmmY) {
    const mIdx = MONTH_ABBR[dMmmY[2].slice(0, 3).toLowerCase()];
    if (mIdx !== undefined) {
      const dt = makeValidSqlDate(Number(dMmmY[3]), mIdx, Number(dMmmY[1]));
      if (dt) return dt;
    }
  }

  const dmy = /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/.exec(raw);
  if (dmy) {
    const dt = makeValidSqlDate(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1]));
    if (dt) return dt;
  }

  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return fallback;
  const yr = parsed.getUTCFullYear();
  if (yr < 1753 || yr > 9999) return fallback;
  return parsed;
}

/* -------------------------------------------------------------------------- */
/* 1. Patient Picker Lookup for Passbooks                                     */
/* -------------------------------------------------------------------------- */

export async function getQrPatientOptions(patId = 0, satId = 0): Promise<QrPatientOption[]> {
  if (!isDbConfigured()) {
    return [
      { id: 561, name: 'Farah Mohammed Khan (PT-004)' },
      { id: 101, name: 'Anita Rajesh Patel (PT-001)' },
      { id: 102, name: 'Meena Suresh Kulkarni (PT-002)' },
    ];
  }
  try {
    const res = await executeDRL<Record<string, unknown>>(
      'spPatientMasterExtDRL',
      buildParams('@PatID,@SatID,@QueryIndex', [patId || 0, satId || 0, 1])
    );
    return rowsFrom<Record<string, unknown>>(res)
      .map((r) => ({
        id: Number(rowVal(r, 'ID', 'PatID') || 0),
        name: String(rowVal(r, 'Name', 'PatName') || '').trim(),
      }))
      .filter((x) => x.id > 0 && x.name);
  } catch {
    return [];
  }
}

/* -------------------------------------------------------------------------- */
/* 2. Passbooks (rptSemonSelf, rptSemonDonor, rptEmbroys)                     */
/* -------------------------------------------------------------------------- */

export async function listSemenSelfSamples(
  patId = 0,
  satId = 0,
  scope: 'self' | 'all' = 'self'
): Promise<SemenSelfSampleRow[]> {
  const effectivePatId = scope === 'all' ? 0 : patId > 0 ? patId : 0;
  if (scope === 'self' && effectivePatId <= 0) {
    return [];
  }

  if (!isDbConfigured()) {
    const demoRows: SemenSelfSampleRow[] = [
      {
        patId: 561,
        patName: 'Farah Mohammed Khan',
        cycSsId: 12,
        freezingId: 'SSF2026004',
        location: 'CC-BA54/C-1/CH-D/CV-U1-WH',
        frozenDate: '2026-09-01',
        validTill: '2027-09-01',
        vol: '2.4',
        sperms: '42',
        motility: '58',
        progMotility: '46',
        discardFlag: false,
        thawId: '',
        status: 'Available',
      },
      {
        patId: 561,
        patName: 'Farah Mohammed Khan',
        cycSsId: 8,
        freezingId: 'SSF2025091',
        location: 'CC-BA54/C-1/CH-C/CV-U2-BL',
        frozenDate: '2025-11-12',
        validTill: '2026-11-12',
        vol: '1.8',
        sperms: '35',
        motility: '50',
        progMotility: '40',
        discardFlag: false,
        thawId: 'IUI1656101',
        status: 'Thawed',
      },
    ];
    return scope === 'all' ? demoRows : demoRows.filter((r) => r.patId === effectivePatId);
  }

  const baseQuery = `
    SELECT ss.PatID,
           ISNULL(pm.PatName, '') AS PatName,
           ss.CycSSID,
           ss.CycSelfSemenFreezingID,
           ss.CycSSLocation,
           ss.CycSSCreationDate,
           ss.CycValidTill,
           ss.CycABVol,
           ss.CycABSperms,
           ss.CycABMotility,
           ss.CycABProgMotility,
           ss.DiscardFlag,
           ss.IUIThawID
    FROM CycSelfSemenFreezing ss
    LEFT JOIN PatientMaster pm ON pm.PatID = ss.PatID
    WHERE (@SatID = 0 OR ss.SatID = @SatID)
      AND (@PatID = 0 OR ss.PatID = @PatID)
    ORDER BY ss.CycSSCreationDate DESC, pm.PatName`;

  try {
    const res = await executeText<Record<string, unknown>>(baseQuery, [
      { name: '@SatID', value: satId || 0 },
      { name: '@PatID', value: effectivePatId },
    ]);
    const rows = rowsFrom<Record<string, unknown>>(res);

    return rows.map((r) => {
      const discardRaw = rowVal(r, 'DiscardFlag').trim().toLowerCase();
      const discardFlag = discardRaw === '1' || discardRaw === 'true';
      const thawId = String(rowVal(r, 'IUIThawID') || '').trim();
      const status: SemenSelfSampleRow['status'] = discardFlag
        ? 'Discarded'
        : thawId
          ? 'Thawed'
          : 'Available';

      return {
        patId: Number(rowVal(r, 'PatID') || 0),
        patName: String(rowVal(r, 'PatName') || '').trim(),
        cycSsId: Number(rowVal(r, 'CycSSID') || 0),
        freezingId: String(rowVal(r, 'CycSelfSemenFreezingID') || '').trim(),
        location: String(rowVal(r, 'CycSSLocation') || '').trim(),
        frozenDate: formatSmartDate(r.CycSSCreationDate) || '',
        validTill: formatSmartDate(r.CycValidTill) || '',
        vol: String(rowVal(r, 'CycABVol') || ''),
        sperms: String(rowVal(r, 'CycABSperms') || ''),
        motility: String(rowVal(r, 'CycABMotility') || ''),
        progMotility: String(rowVal(r, 'CycABProgMotility') || ''),
        discardFlag,
        thawId,
        status,
      };
    });
  } catch {
    return [];
  }
}

export async function getDonorPassbookLookups(): Promise<{
  donorLabs: DonorLabOption[];
  bloodGroups: string[];
}> {
  if (!isDbConfigured()) {
    return {
      donorLabs: [
        { id: 1, name: 'CryoBank Mumbai' },
        { id: 2, name: 'AndroLab Pune' },
      ],
      bloodGroups: ['O +ve', 'A +ve', 'B +ve', 'AB +ve', 'O -ve'],
    };
  }
  let donorLabs: DonorLabOption[] = [];
  let bloodGroups: string[] = [];
  try {
    const labRes = await executeDRL<Record<string, unknown>>(
      'spDonorLabMasterExtDRL',
      buildParams('@SatID,@QueryIndex', [0, 1])
    );
    donorLabs = rowsFrom<Record<string, unknown>>(labRes)
      .map((r) => ({
        id: Number(rowVal(r, 'ID', 'DonorLabID') || 0),
        name: String(rowVal(r, 'Name', 'DonorLabName') || '').trim(),
      }))
      .filter((l) => l.id > 0 && l.name);
  } catch {
    donorLabs = [];
  }
  try {
    const bgRes = await executeDRL<Record<string, unknown>>(
      'spbloodGrop',
      buildParams('@sdDonorLabID', [-1])
    );
    bloodGroups = rowsFrom<Record<string, unknown>>(bgRes)
      .map((r) => String(rowVal(r, 'sdBloodGroup') || '').trim())
      .filter(Boolean);
  } catch {
    bloodGroups = [];
  }
  return { donorLabs, bloodGroups };
}

export async function getDonorBloodGroupsForLab(donorLabId: number): Promise<string[]> {
  if (!isDbConfigured()) {
    return ['O +ve', 'A +ve', 'B +ve', 'AB +ve', 'O -ve'];
  }
  try {
    const res = await executeDRL<Record<string, unknown>>(
      'spbloodGrop',
      buildParams('@sdDonorLabID', [donorLabId])
    );
    return rowsFrom<Record<string, unknown>>(res)
      .map((r) => String(rowVal(r, 'sdBloodGroup') || '').trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

export async function runPassbookReport(params: {
  kind: PassbookKind;
  patId?: number;
  satId?: number;
  fromDate?: string;
  toDate?: string;
  donorLabId?: number;
  bloodGroup?: string;
}): Promise<ReportRow[]> {
  const from = toSqlDateInput(params.fromDate, new Date(Date.now() - 365 * 86400_000 * 3));
  const to = toSqlDateInput(params.toDate, new Date());

  if (!isDbConfigured()) {
    return getDemoPassbookRows(params.kind);
  }

  switch (params.kind) {
    case 'semen-self': {
      const res = await executeDRL<ReportRow>(
        'spRptSemonSelf',
        buildParams('@PatID,@passbookID,@CycID,@fromDate,@toDate', [
          params.patId ?? -1,
          0,
          0,
          from,
          to,
        ])
      );
      return rowsFrom<ReportRow>(res);
    }
    case 'semen-donor': {
      const res = await executeDRL<ReportRow>(
        'spRptSemonDonor',
        buildParams('@sdDonorLabID,@sdBloodGroup,@CycID', [
          params.donorLabId ?? -1,
          params.bloodGroup && params.bloodGroup !== '0' ? params.bloodGroup : 'ALL',
          params.satId ?? 0,
        ])
      );
      return rowsFrom<ReportRow>(res);
    }
    case 'oocytes': {
      const res = await executeDRL<ReportRow>(
        'spRptOocytes',
        buildParams('@PatID,@passbookID,@CycID,@fromDate,@toDate', [
          params.patId ?? -1,
          0,
          0,
          from,
          to,
        ])
      );
      return rowsFrom<ReportRow>(res);
    }
    case 'embryos-self': {
      const res = await executeDRL<ReportRow>(
        'spRptEmbryos',
        buildParams('@PatID,@passbookID,@CycID,@fromDate,@toDate', [
          params.patId ?? -1,
          0,
          0,
          from,
          to,
        ])
      );
      return rowsFrom<ReportRow>(res);
    }
    case 'embryos-recipient': {
      const res = await executeDRL<ReportRow>(
        'spRptEmbryosRecipient',
        buildParams('@PatID,@passbookID,@CycID,@fromDate,@toDate', [
          params.patId ?? -1,
          0,
          0,
          from,
          to,
        ])
      );
      return rowsFrom<ReportRow>(res);
    }
    case 'oocytes-passbook': {
      const res = await executeDRL<ReportRow>(
        'spRptOcytePassbook',
        buildParams('@PatID,@passbookID,@CycID,@fromDate,@toDate', [
          params.patId ?? -1,
          0,
          0,
          from,
          to,
        ])
      );
      return rowsFrom<ReportRow>(res);
    }
  }
}

function getDemoPassbookRows(kind: PassbookKind): ReportRow[] {
  switch (kind) {
    case 'semen-self':
      return [
        {
          PatName: 'Farah Mohammed Khan',
          SampleId: 'S-2026-004',
          CycSelfSemenFreezingID: 'SSF2026004',
          FreezingDate: '2026-09-01',
          FreezCount: 4,
          Thawdate: '2026-09-10',
          ThawId: 'IUI1656101',
          TotalThaw: 1,
          DiscardFlag: 0,
          Balance: 3,
        },
        {
          PatName: 'Anita Rajesh Patel',
          SampleId: 'S-2026-001',
          CycSelfSemenFreezingID: 'SSF2026001',
          FreezingDate: '2026-08-12',
          FreezCount: 3,
          Thawdate: '',
          ThawId: '',
          TotalThaw: 0,
          DiscardFlag: 0,
          Balance: 3,
        },
      ];
    case 'semen-donor':
      return [
        {
          DonorLabname: 'CryoBank Mumbai',
          sdDonorID: 'DN-4412',
          sdBloodGroup: 'O +ve',
          FrozenDate: '2026-07-18',
          FreezCount: 5,
          sdsemenqty: 5,
          ThawID: 'IUI1656102',
          Thawdate: '2026-09-04',
          TotalThaw: 2,
          Balance: 3,
        },
        {
          DonorLabname: 'AndroLab Pune',
          sdDonorID: 'DN-2190',
          sdBloodGroup: 'B +ve',
          FrozenDate: '2026-08-22',
          FreezCount: 4,
          sdsemenqty: 4,
          ThawID: '',
          Thawdate: '',
          TotalThaw: 0,
          Balance: 4,
        },
      ];
    case 'oocytes':
      return [
        {
          Rnum: 1,
          PatName: 'Farah Mohammed Khan',
          Cycid: 'C202600158',
          FDate: '2026-09-08',
          TotalFresh: 14,
          TotalusedF: 8,
          Donor: 'Self',
          TotalD: 0,
          ThawCycle: 'THO2026009',
          TotalThaw: 6,
          NotSurvivied: 1,
          Survivied: 5,
          RecipientName: '-',
        },
      ];
    case 'embryos-self':
      return [
        {
          PatName: 'Farah Mohammed Khan',
          CycOType: 'OP+ET',
          CycID: 'C202600158',
          FreezeDate: '2026-09-13',
          TotalEmbroys: 6,
          TotalET: 2,
          ETEDSTransfer: 2,
          ETEDSFreeze: 0,
          ETEDSStuck: 0,
          ETEDSDiscard: 0,
          ETEDSDonateResearch: 0,
          ETEDSBlastocyst: 4,
          ETBalance: 0,
          totalBT: 4,
          BTBDSTransfer: 0,
          BTBDSFreeze: 4,
          BTBDSStuck: 0,
          BTBDSDiscard: 0,
          BTBDSDonate: 0,
          BTBalance: 4,
        },
      ];
    case 'embryos-recipient':
      return [
        {
          PatName: 'Meena Suresh Kulkarni',
          CycID: 'ER2026004',
          ThawCycleDate: '2026-09-05',
          TotalFreshDonated: 4,
          totalFreshET: 2,
          totalFreshBT: 0,
          TotalThaw: 2,
          TotalSurvived: 2,
          TotalNotSurvived: 0,
          totalThawET: 0,
          totalThawBT: 2,
          ETDonate: 2,
          ETUsedCycle: 2,
          ETFrozen: 0,
          BTDonate: 2,
          BTUsedCycle: 2,
          BTFrozen: 0,
          BTFreshBalance: 0,
        },
      ];
    case 'oocytes-passbook':
      return [
        {
          rowno: 1,
          nameofpat: 'Farah Mohammed Khan',
          Retricycle: 'C202600158',
          cycledate: '2026-09-08',
          totalrerival: 14,
          freshOcyte: 8,
          ocytefrozen: 6,
          donor: '-',
          receivefrmcnt: 0,
          dateofthaw: '2026-09-19',
          ThawCycleId: 'THO2026012',
          totalocytthaw: 4,
          notsurvived: 0,
          postthawsurvived: 4,
          receipient: '-',
        },
      ];
  }
}

/* -------------------------------------------------------------------------- */
/* 3. Andrology: Semen Self Freeze & Valid Till                               */
/* -------------------------------------------------------------------------- */

export async function listSemenSelfFreezeOptions(
  patId: number,
  satId: number
): Promise<SemenFreezeOption[]> {
  if (!isDbConfigured()) {
    return [
      {
        freezingId: 'SSF2026004',
        creationDate: '2026-09-01',
        validTill: '2027-09-01',
        displayText: 'SSF2026004 - 01-Sep-2026 | Valid Till: 01-Sep-2027',
      },
      {
        freezingId: 'SSF2025091',
        creationDate: '2025-11-12',
        validTill: '2026-11-12',
        displayText: 'SSF2025091 - 12-Nov-2025 | Valid Till: 12-Nov-2026',
      },
    ];
  }

  try {
    const res = await executeDRL<Record<string, unknown>>(
      'spSemenSelfFreezeExtDRL',
      buildParams('@PatID,@SatID,@QueryIndex', [patId, satId || 0, 2])
    );
    return rowsFrom<Record<string, unknown>>(res)
      .map((r) => {
        const freezingId = String(rowVal(r, 'CycSelfSemenFreezingID') || '').trim();
        const creationDate = formatSmartDate(r.CycSSCreationDate) || '-';
        const validTill = formatSmartDate(r.CycValidTill) || '-';
        return {
          freezingId,
          creationDate,
          validTill,
          displayText: `${freezingId} - ${creationDate} | Valid Till: ${validTill}`,
        };
      })
      .filter((x) => Boolean(x.freezingId));
  } catch {
    return [];
  }
}

export async function loadSemenSelfFreezeReport(
  patId: number,
  satId: number,
  freezingId: string
): Promise<SemenSelfFreezeResult | null> {
  if (!freezingId) return null;

  if (!isDbConfigured()) {
    return {
      freezingId,
      location: 'CC-BA54/C-1/CH-D/CV-U1-WH',
      row: {
        PatName: 'Farah Mohammed Khan',
        PatHusbName: 'Mohammed Shaikh',
        CycSelfSemenFreezingID: freezingId,
        CycSSCreationDate: '2026-09-01',
        CycValidTill: '2027-09-01',
        CycAbstinence: '3',
        LabOptName: 'Dr. Kavita Rao',
        MtdName: 'Masturbation',
        CollProbName: 'Nil',
        ContaminationName: 'None',
        AppName: 'Normal Opalescent',
        ColName: 'Greyish White',
        ViscoName: 'Normal',
        CycNMPH1: '4',
        CycNMPH2: '5',
        LiqName: 'Complete',
        CycTimeOfLiq: '20',
        CycAgglut: 'Absent',
        CycAntibodies: 'Negative',
        FrucName: 'Positive',
        CycpH: '7.4',
        CycVelocity: '45',
        LinName: 'Linear',
        CycABVol: '2.4',
        CycABSperms: '42',
        CycABMotility: '58',
        CycABProgMotility: '46',
        CycABGrade1: '24',
        CycABGrade2: '22',
        CycABGrade3: '12',
        CycABGrade4: '42',
        CycABWBC: '1-2 / hpf',
        CycABRBC: 'Nil',
        CycABECell: 'Occasional',
        CycABRCell: 'Nil',
        Impression: 'Normozoospermia — Suitable for cryopreservation.',
      },
    };
  }

  const res = await executeDRL<ReportRow>(
    'spRptSemenFreezing',
    buildParams('@PatID,@SatID,@SemenFreezingID', [patId, satId || 0, freezingId])
  );
  const rows = rowsFrom<ReportRow>(res);
  if (!rows.length) return null;

  let location = String(rowVal(rows[0], 'CycSSLocation', 'Location') || '').trim();
  if (!location) {
    try {
      const locRes = await executeText<Record<string, unknown>>(
        `SELECT TOP 1 CycSSLocation FROM CycSelfSemenFreezing
         WHERE CycSelfSemenFreezingID = @fid AND PatID = @pid AND (@sid = 0 OR SatID = @sid)`,
        [
          { name: '@fid', value: freezingId },
          { name: '@pid', value: patId },
          { name: '@sid', value: satId || 0 },
        ]
      );
      location = String(locRes.recordset?.[0]?.CycSSLocation || '').trim();
    } catch {
      /* ignore */
    }
  }

  return {
    freezingId,
    location,
    row: rows[0],
  };
}

function classifyValidTill(validTillRaw: unknown): {
  status: ValidTillStatus;
  daysRemaining: number | null;
  formattedDate: string;
} {
  const formattedDate = formatSmartDate(validTillRaw) || '-';
  if (!validTillRaw) {
    return { status: 'Valid', daysRemaining: null, formattedDate };
  }
  const vt = new Date(String(validTillRaw));
  if (Number.isNaN(vt.getTime())) {
    return { status: 'Valid', daysRemaining: null, formattedDate };
  }
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  vt.setHours(0, 0, 0, 0);
  const diffDays = Math.round((vt.getTime() - today.getTime()) / 86400_000);
  if (diffDays < 0) return { status: 'Expired', daysRemaining: diffDays, formattedDate };
  if (diffDays <= 30) return { status: 'Expiring soon', daysRemaining: diffDays, formattedDate };
  return { status: 'Valid', daysRemaining: diffDays, formattedDate };
}

export async function loadSemenValidTillReport(
  fromDate: string,
  toDate: string,
  satId = 0
): Promise<SemenValidTillResult> {
  const fallbackFrom = new Date();
  fallbackFrom.setMonth(fallbackFrom.getMonth() - 3);
  const fallbackTo = new Date();
  fallbackTo.setMonth(fallbackTo.getMonth() + 1);

  const fromDt = toSqlDateInput(fromDate, fallbackFrom);
  const toDt = toSqlDateInput(toDate, fallbackTo);

  let rawRows: ReportRow[] = [];
  if (!isDbConfigured()) {
    const today = new Date();
    const dExpired = new Date(today.getTime() - 10 * 86400_000).toISOString().slice(0, 10);
    const dSoon = new Date(today.getTime() + 14 * 86400_000).toISOString().slice(0, 10);
    const dValid = new Date(today.getTime() + 120 * 86400_000).toISOString().slice(0, 10);
    rawRows = [
      {
        patname: 'Mohammed Shaikh (Farah Khan)',
        CycSelfSemenFreezingID: 'SSF2025042',
        CycSSLocation: 'CC-BA54/C-1/CH-B/CV-U1-RD',
        CycSSCreationDate: '2025-09-01',
        CycValidTill: dExpired,
        CycABVol: '2.0',
        CycABSperms: '36',
        CycABMotility: '52',
      },
      {
        patname: 'Rajesh Patel (Anita Patel)',
        CycSelfSemenFreezingID: 'SSF2025099',
        CycSSLocation: 'CC-BA54/C-2/CH-A/CV-U3-BL',
        CycSSCreationDate: '2025-12-28',
        CycValidTill: dSoon,
        CycABVol: '2.5',
        CycABSperms: '44',
        CycABMotility: '60',
      },
      {
        patname: 'Suresh Kulkarni (Meena Kulkarni)',
        CycSelfSemenFreezingID: 'SSF2026015',
        CycSSLocation: 'CC-BA54/C-3/CH-D/CV-U2-GR',
        CycSSCreationDate: '2026-04-14',
        CycValidTill: dValid,
        CycABVol: '3.1',
        CycABSperms: '55',
        CycABMotility: '64',
      },
    ];
  } else {
    const res = await executeDRL<ReportRow>(
      'spRptSemenSelfFreezeValidTill',
      buildParams('@fromdate,@todate,@SatID', [fromDt, toDt, satId || 0])
    );
    rawRows = rowsFrom<ReportRow>(res);
  }

  let expired = 0;
  let soon = 0;
  let valid = 0;
  const rows: SemenValidTillRow[] = rawRows.map((r) => {
    const info = classifyValidTill(rowVal(r, 'CycValidTill'));
    if (info.status === 'Expired') expired += 1;
    else if (info.status === 'Expiring soon') soon += 1;
    else valid += 1;

    return {
      patName: String(rowVal(r, 'patname', 'PatName') || '').trim(),
      freezingId: String(rowVal(r, 'CycSelfSemenFreezingID') || '').trim(),
      location: String(rowVal(r, 'CycSSLocation') || '').trim(),
      frozenDate: formatSmartDate(rowVal(r, 'CycSSCreationDate')) || '-',
      validTill: info.formattedDate,
      status: info.status,
      daysRemaining: info.daysRemaining,
      vol: String(rowVal(r, 'CycABVol') || ''),
      sperms: String(rowVal(r, 'CycABSperms') || ''),
      motility: String(rowVal(r, 'CycABMotility') || ''),
    };
  });

  return {
    fromDate: formatSmartDate(fromDt) || fromDate,
    toDate: formatSmartDate(toDt) || toDate,
    stats: {
      total: rows.length,
      expired,
      soon,
      valid,
    },
    rows,
  };
}

/* -------------------------------------------------------------------------- */
/* 4. Statistics: Fresh Cycles, Frozen Cycles & Ratios (RptRatio.aspx)        */
/* -------------------------------------------------------------------------- */

function isFrozenCycleCategory(raw: string): boolean {
  const t = (raw || '').trim().toUpperCase();
  return (
    t === '1' ||
    t === '3' ||
    t === '4' ||
    t.includes('FET') ||
    t.includes('FROZEN') ||
    t.includes('THAW') ||
    t.includes('THO') ||
    t.includes('ER')
  );
}

export async function loadStatisticsReport(params: {
  kind: StatisticsKind;
  fromDate: string;
  toDate: string;
  satId?: number;
}): Promise<StatisticsResult> {
  const defaultFrom = new Date();
  defaultFrom.setMonth(defaultFrom.getMonth() - 6);
  const fromDt = toSqlDateInput(params.fromDate, defaultFrom);
  const toDt = toSqlDateInput(params.toDate, new Date());
  const satId = params.satId || 0;

  let cycles: StatisticsCycleRow[] = [];
  let ratios: StatisticsRatioRow[] = [];

  if (!isDbConfigured()) {
    const demoAll: StatisticsCycleRow[] = [
      {
        cycId: 'C202600158',
        patId: 561,
        patName: 'Farah Mohammed Khan',
        patAge: '37',
        cycleType: 'OP+ET',
        cycleDate: '2026-09-08',
        doctorName: 'Dr. Sachin Kadam',
        etCount: 2,
        btCount: 1,
        outcome: 'Pregnant',
        bhcgDate: '2026-09-22',
        deliveryStatus: 'On Going',
      },
      {
        cycId: 'C202600144',
        patId: 101,
        patName: 'Anita Rajesh Patel',
        patAge: '32',
        cycleType: 'OP+ET',
        cycleDate: '2026-08-19',
        doctorName: 'Dr. Satish Sharma',
        etCount: 2,
        btCount: 0,
        outcome: 'Not Pregnant',
        bhcgDate: '2026-09-02',
        deliveryStatus: '-',
      },
      {
        cycId: 'C202600161',
        patId: 102,
        patName: 'Meena Suresh Kulkarni',
        patAge: '34',
        cycleType: 'FET',
        cycleDate: '2026-09-11',
        doctorName: 'Dr. Sachin Kadam',
        etCount: 0,
        btCount: 2,
        outcome: 'Pregnant',
        bhcgDate: '2026-09-25',
        deliveryStatus: 'On Going',
      },
      {
        cycId: 'C202600139',
        patId: 103,
        patName: 'Priya Vikram Deshmukh',
        patAge: '35',
        cycleType: 'THO',
        cycleDate: '2026-08-05',
        doctorName: 'Dr. Satish Sharma',
        etCount: 2,
        btCount: 0,
        outcome: 'Pregnant',
        bhcgDate: '2026-08-20',
        deliveryStatus: 'Delivered',
      },
    ];
    cycles =
      params.kind === 'frozen-cycles'
        ? demoAll.filter((c) => isFrozenCycleCategory(c.cycleType))
        : params.kind === 'fresh-cycles'
          ? demoAll.filter((c) => !isFrozenCycleCategory(c.cycleType))
          : demoAll;

    ratios = [
      { qtype: 'Clinical Pregnancy Rate', ratio: '52.4%', n1: '22', d1: '42', n2: '0', d2: '0', ntotal: '22', dtotal: '42' },
      { qtype: 'Ongoing Pregnancy Rate', ratio: '45.2%', n1: '19', d1: '42', n2: '0', d2: '0', ntotal: '19', dtotal: '42' },
      { qtype: 'Implantation Rate', ratio: '34.8%', n1: '24', d1: '69', n2: '0', d2: '0', ntotal: '24', dtotal: '69' },
      { qtype: 'Take Home Baby Rate', ratio: '38.1%', n1: '16', d1: '42', n2: '0', d2: '0', ntotal: '16', dtotal: '42' },
      { qtype: 'Abortion Rate', ratio: '13.6%', n1: '3', d1: '22', n2: '0', d2: '0', ntotal: '3', dtotal: '22' },
      { qtype: 'Metaphase II Rate', ratio: '78.5%', n1: '292', d1: '372', n2: '0', d2: '0', ntotal: '292', dtotal: '372' },
    ];
  } else {
    try {
      const cycleRes = await executeText<Record<string, unknown>>(
        `SELECT c.CycID,
                c.PatID,
                ISNULL(pm.PatName, '') AS PatName,
                pm.PatAge,
                c.CycOType,
                COALESCE(c.CycODate, c.CycOCreatedDate) AS CycDate,
                ISNULL(doc.DocName, '') AS DoctorName,
                c.CycOPreStatus AS OutcomeStatus,
                c.CycOBHCGDate AS BhcgDate,
                c.CycODeliveryStatus AS DeliveryStatus,
                (SELECT COUNT(1) FROM CycETDetails et WHERE et.CycID = c.CycID AND et.PatID = c.PatID) AS ETCount,
                (SELECT COUNT(1) FROM CycBTDetails bt WHERE bt.CycID = c.CycID AND bt.PatID = c.PatID) AS BTCount
         FROM CycOutCome c
         LEFT JOIN PatientMaster pm ON pm.PatID = c.PatID
         LEFT JOIN DoctorMaster doc ON doc.DocID = c.CycODoctor
         WHERE (@SatID = 0 OR c.SatID = @SatID)
           AND COALESCE(c.CycODate, c.CycOCreatedDate) BETWEEN @FromDate AND @ToDate
         ORDER BY COALESCE(c.CycODate, c.CycOCreatedDate) DESC`,
        [
          { name: '@SatID', value: satId },
          { name: '@FromDate', value: fromDt },
          { name: '@ToDate', value: toDt },
        ]
      );
      const mapped = rowsFrom<Record<string, unknown>>(cycleRes).map((r) => {
        const typeText = normalizeCycleType(String(rowVal(r, 'CycOType') || 'OP+ET'));
        const outRaw = String(rowVal(r, 'OutcomeStatus') || '').trim();
        const outcome =
          outRaw === '0'
            ? 'Pregnant'
            : outRaw === '1'
              ? 'Not Pregnant'
              : outRaw === '2'
                ? 'Not Known'
                : outRaw || '-';
        return {
          cycId: String(rowVal(r, 'CycID') || '').trim(),
          patId: Number(rowVal(r, 'PatID') || 0),
          patName: String(rowVal(r, 'PatName') || '').trim(),
          patAge: String(rowVal(r, 'PatAge') || ''),
          cycleType: typeText,
          cycleDate: formatSmartDate(rowVal(r, 'CycDate')) || '-',
          doctorName: String(rowVal(r, 'DoctorName') || '').trim(),
          etCount: Number(rowVal(r, 'ETCount') || 0),
          btCount: Number(rowVal(r, 'BTCount') || 0),
          outcome,
          bhcgDate: formatSmartDate(rowVal(r, 'BhcgDate')) || '-',
          deliveryStatus: String(rowVal(r, 'DeliveryStatus') || '').trim() || '-',
        };
      });

      cycles =
        params.kind === 'frozen-cycles'
          ? mapped.filter((c) => isFrozenCycleCategory(c.cycleType))
          : params.kind === 'fresh-cycles'
            ? mapped.filter((c) => !isFrozenCycleCategory(c.cycleType))
            : mapped;
    } catch {
      cycles = [];
    }

    try {
      const ratioRes = await executeDRL<Record<string, unknown>>(
        'spAllFormulas',
        buildParams('@StartDate,@EndDate,@SatID,@Sds', [fromDt, toDt, satId || 0, 'S'])
      );
      ratios = rowsFrom<Record<string, unknown>>(ratioRes).map((r) => ({
        qtype: String(rowVal(r, 'qtype') || '').trim(),
        ratio: String(rowVal(r, 'ratio') || '').trim(),
        n1: String(rowVal(r, 'n1') ?? ''),
        d1: String(rowVal(r, 'd1') ?? ''),
        n2: String(rowVal(r, 'n2') ?? ''),
        d2: String(rowVal(r, 'd2') ?? ''),
        ntotal: String(rowVal(r, 'ntotal') ?? ''),
        dtotal: String(rowVal(r, 'dtotal') ?? ''),
      }));
    } catch {
      ratios = [];
    }
  }

  const totalCycles = cycles.length;
  const etTransfers = cycles.filter((c) => c.etCount > 0 || c.btCount > 0).length;
  const pregnantCount = cycles.filter((c) => c.outcome.toLowerCase() === 'pregnant').length;
  const ongoingOrDelivered = cycles.filter((c) => {
    const d = c.deliveryStatus.toLowerCase();
    return d.includes('going') || d.includes('deliv');
  }).length;
  const abortedCount = cycles.filter((c) => c.deliveryStatus.toLowerCase().includes('abort')).length;
  const ages = cycles.map((c) => Number(c.patAge)).filter((n) => Number.isFinite(n) && n > 0);
  const meanAge = ages.length ? Number((ages.reduce((a, b) => a + b, 0) / ages.length).toFixed(1)) : 0;
  const pregnancyRate = totalCycles ? Number(((pregnantCount / totalCycles) * 100).toFixed(1)) : 0;

  return {
    kind: params.kind,
    fromDate: formatSmartDate(fromDt) || params.fromDate,
    toDate: formatSmartDate(toDt) || params.toDate,
    summary: {
      totalCycles,
      etTransfers,
      pregnantCount,
      pregnancyRate,
      ongoingOrDelivered,
      abortedCount,
      meanAge,
    },
    cycles,
    ratios,
  };
}

/* -------------------------------------------------------------------------- */
/* 5. Pictures Report Cycle List (RptEmbryosPictures.aspx: ART + IUI cycles)  */
/* -------------------------------------------------------------------------- */

export async function listPictureCycles(patId: number, satId: number): Promise<PicturesCycleOption[]> {
  if (!isDbConfigured()) {
    return [
      { cycId: 'C202600158', cycDate: '2026-09-08', cycType: 'OP+ET', displayLabel: '08-Sep-2026 · C202600158 · OP+ET' },
      { cycId: 'IUI1656101', cycDate: '2026-09-03', cycType: 'IUI Single Husband', displayLabel: '03-Sep-2026 · IUI1656101 · IUI' },
    ];
  }

  const combined: PicturesCycleOption[] = [];
  const seen = new Set<string>();

  try {
    const res = await executeDRL<Record<string, unknown>>(
      'spCycleForMedia',
      buildParams('@PatID,@SatID,@QueryIndex', [patId, satId || 0, 1])
    );
    for (const r of rowsFrom<Record<string, unknown>>(res)) {
      const cycId = String(rowVal(r, 'CycID', 'cycid') || '').trim();
      if (!cycId || seen.has(cycId.toUpperCase())) continue;
      seen.add(cycId.toUpperCase());
      const cycDate = formatSmartDate(r.CycODate || r.CycDate) || '';
      const cycType = normalizeCycleType(String(rowVal(r, 'CycOType') || 'ART'));
      combined.push({
        cycId,
        cycDate,
        cycType,
        displayLabel: [cycDate, cycId, cycType].filter(Boolean).join(' · '),
      });
    }
  } catch {
    /* ignore */
  }

  // Match smart RptEmbryosPictures.aspx.cs: also append IUI cycles
  try {
    const iuiRes = await executeText<Record<string, unknown>>(
      `SELECT u.IUIID AS CycID,
              COALESCE(o.IUIODate, a.IUIADate, u.IUIUODateOfCreation) AS CycODate,
              ISNULL(cm.CommName, 'IUI') AS CycOType
       FROM IUIUterusOvaries u
       LEFT JOIN IUIOutCome o ON o.IUIID = u.IUIID AND o.PatID = u.PatID AND o.SatID = u.SatID
       LEFT JOIN (
           SELECT IUIID, PatID, MIN(IUIADate) AS IUIADate
           FROM IUIAnalysis
           GROUP BY IUIID, PatID
       ) a ON a.IUIID = u.IUIID AND a.PatID = u.PatID
       LEFT JOIN CommonMaster cm ON cm.CommID = u.IUIIndication
       WHERE u.PatID = @PatID AND (@SatID = 0 OR u.SatID = @SatID)`,
      [
        { name: '@PatID', value: patId },
        { name: '@SatID', value: satId || 0 },
      ]
    );
    for (const r of rowsFrom<Record<string, unknown>>(iuiRes)) {
      const cycId = String(rowVal(r, 'CycID') || '').trim();
      if (!cycId || seen.has(cycId.toUpperCase())) continue;
      seen.add(cycId.toUpperCase());
      const cycDate = formatSmartDate(r.CycODate) || '';
      const cycType = String(rowVal(r, 'CycOType') || 'IUI').trim();
      combined.push({
        cycId,
        cycDate,
        cycType,
        displayLabel: [cycDate, cycId, cycType].filter(Boolean).join(' · '),
      });
    }
  } catch {
    /* ignore */
  }

  return combined;
}
