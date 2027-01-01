import { isDbConfigured } from '@/lib/db/pool';
import { buildParams, executeDRL, executeText } from '@/lib/db/spExecutor';
import { formatSmartDate, rowVal } from '@/lib/db/row';
import { getCycleCategoryDisplay } from '@/lib/services-server/reports.service';
import type { LookupItem } from '@/lib/types/master';

export interface ClinicalCycleDate {
  cycId: string;
  cycleDate: string;
  label: string;
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatDdMmmYyyy(value: unknown): string {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(String(value));
  if (Number.isNaN(date.getTime())) {
    const raw = String(value).trim();
    return raw;
  }
  const dd = String(date.getDate()).padStart(2, '0');
  const mmm = MONTH_NAMES[date.getMonth()];
  return `${dd}-${mmm}-${date.getFullYear()}`;
}

/**
 * Matches legacy smart CommonUtilities.FormatCycleDropdownDisplayText:
 * "29-Aug-2026 - Farah Mohammed Khan - Cycle ID: C41 (Fresh Cycle)"
 */
export function formatCycleDropdownDisplayText(
  dateStr: string,
  cycId: string,
  rawType: string,
  patName: string
): string {
  const catDisplay = rawType.trim() ? getCycleCategoryDisplay(rawType) : '';
  const cleanCycId = (cycId || '').trim();
  const hasCycId = Boolean(cleanCycId) && cleanCycId !== '0';
  const hasCat = Boolean(catDisplay);
  const name = (patName || '').trim();
  const datePart = (dateStr || '').trim();

  let core: string;
  if (hasCycId && hasCat) {
    core = `${datePart} - Cycle ID: ${cleanCycId} (${catDisplay})`;
  } else if (hasCycId) {
    core = `${datePart} - Cycle ID: ${cleanCycId}`;
  } else if (hasCat) {
    core = `${datePart} (${catDisplay})`;
  } else {
    core = datePart;
  }

  if (!name || core.toLowerCase().includes(name.toLowerCase())) {
    return core;
  }

  if (datePart && core.startsWith(datePart)) {
    let rest = core.slice(datePart.length).trimStart();
    if (rest.startsWith('-')) rest = rest.slice(1).trimStart();
    return rest ? `${datePart} - ${name} - ${rest}` : `${datePart} - ${name}`;
  }

  return `${name} - ${core}`;
}

async function fetchPatientName(patId: number): Promise<string> {
  try {
    const res = await executeText<Record<string, unknown>>(
      `SELECT TOP 1 PatName FROM PatientMaster WHERE PatID = @PatID`,
      [{ name: '@PatID', value: patId }]
    );
    return rowVal(res.recordset?.[0] || {}, 'PatName').trim();
  } catch {
    return '';
  }
}

/**
 * Fetch dynamic cycle dates for a patient via spCycOutComeExtDRL (and optionally
 * merge spCycMonitoringChartCycleDayExtDRL QueryIndex = 3 for IVF/ICSI),
 * formatted identically to legacy smART IVF/ICSI/ET/BT cycle dropdowns.
 */
export async function getClinicalCycleDates(
  patId: number,
  satId: number,
  options?: { includeMonitoringCycles?: boolean }
): Promise<ClinicalCycleDate[]> {
  if (!patId || !isDbConfigured()) return [];

  try {
    const [outcomeRes, monitoringRes, patientName] = await Promise.all([
      executeDRL<Record<string, unknown>>(
        'spCycOutComeExtDRL',
        buildParams('@PatID,@SatID,@QueryIndex', [patId, satId || 0, 1])
      ),
      options?.includeMonitoringCycles
        ? executeDRL<Record<string, unknown>>(
            'spCycMonitoringChartCycleDayExtDRL',
            buildParams('@CycID,@PatID,@SatID,@CycMCCDDate,@QueryIndex', [
              '',
              patId,
              satId || 0,
              new Date(),
              3,
            ])
          ).catch(() => null)
        : Promise.resolve(null),
      fetchPatientName(patId),
    ]);

    const byKey = new Map<string, ClinicalCycleDate>();

    if (monitoringRes?.recordset?.length) {
      for (const r of monitoringRes.recordset) {
        const cycId = rowVal(r, 'CycID', 'CycleID').trim();
        if (!cycId) continue;
        const rawDate = r.CycMCCDDate ?? r.CycODate ?? r.CycDate;
        const dateStr = formatDdMmmYyyy(rawDate) || cycId;
        const rowPatName = rowVal(r, 'PatName').trim() || patientName;
        const rawType = rowVal(r, 'CycOType', 'CycleType', 'CycType').trim();
        byKey.set(cycId.toLowerCase(), {
          cycId,
          cycleDate: formatSmartDate(rawDate),
          label: formatCycleDropdownDisplayText(dateStr, cycId, rawType, rowPatName),
        });
      }
    }

    for (const r of outcomeRes.recordset || []) {
      const cycId = rowVal(r, 'CycID', 'CycleID').trim();
      if (!cycId) continue;
      const rawDate = r.CycODate ?? r.CycDate;
      const dateStr = formatDdMmmYyyy(rawDate) || cycId;
      const rowPatName = rowVal(r, 'PatName').trim() || patientName;
      const rawType = rowVal(r, 'CycOType', 'CycleType', 'CycType').trim();
      byKey.set(cycId.toLowerCase(), {
        cycId,
        cycleDate: formatSmartDate(rawDate),
        label: formatCycleDropdownDisplayText(dateStr, cycId, rawType, rowPatName),
      });
    }

    return Array.from(byKey.values());
  } catch (err) {
    console.error('Error in getClinicalCycleDates:', err);
    return [];
  }
}

/**
 * Fetch doctors / surgeons for clinical modules from DoctorMaster or login_master
 */
export async function getClinicalDoctors(): Promise<LookupItem[]> {
  if (!isDbConfigured()) {
    return [
      { id: 1, name: 'Dr. Satish Sharma' },
      { id: 2, name: 'Dr. Anjali Mehta' },
    ];
  }

  try {
    const spRes = await executeDRL<Record<string, unknown>>(
      'spDoctorMasterExtDRL',
      buildParams('@DocID,@QueryIndex', [0, 1])
    );
    if (spRes.recordset && spRes.recordset.length > 0) {
      return spRes.recordset.map((r) => ({
        id: Number(r.ID ?? r.DocID),
        name: String(r.Name ?? r.DocName ?? '').trim(),
      }));
    }
  } catch {
    // fallback below
  }

  try {
    const result = await executeText<Record<string, unknown>>(
      `SELECT DocID AS ID, DocName AS Name FROM DoctorMaster ORDER BY DocName`
    );
    if (result.recordset && result.recordset.length > 0) {
      return result.recordset.map((r) => ({
        id: Number(r.ID),
        name: String(r.Name || '').trim(),
      }));
    }
  } catch {
    // fallback to login_master
  }

  try {
    const res = await executeText<Record<string, unknown>>(
      `SELECT ID, UserName AS Name FROM login_master WHERE UserStatus = 1 ORDER BY UserName`
    );
    return (res.recordset || []).map((r) => ({
      id: Number(r.ID),
      name: String(r.Name || '').trim(),
    }));
  } catch {
    return [
      { id: 1, name: 'Dr. Satish Sharma' },
      { id: 2, name: 'Dr. Anjali Mehta' },
    ];
  }
}
