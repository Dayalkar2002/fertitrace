import { executeDRL, executeText, buildParams } from '@/lib/db/spExecutor';
import {
  listConsumableInventory,
  listQRHistory,
  listTraceabilityAuditLogs,
} from '@/lib/services-server/fertitrace-qr.service';
import type {
  DashboardCycleStageItem,
  DashboardEmbryoStageItem,
  DashboardNotificationItem,
  DashboardScheduleItem,
  DashboardWitnessLogItem,
} from '@/lib/services/dashboard';

async function safeCount(sql: string, parameters: { name: string; value: unknown }[] = []): Promise<number> {
  try {
    const result = await executeText<Record<string, unknown>>(sql, parameters);
    return Number(result.recordset?.[0]?.cnt ?? 0) || 0;
  } catch {
    return 0;
  }
}

async function safeRows(
  sql: string,
  parameters: { name: string; value: unknown }[] = []
): Promise<Record<string, unknown>[]> {
  try {
    const result = await executeText<Record<string, unknown>>(sql, parameters);
    return result.recordset || [];
  } catch {
    return [];
  }
}

async function safeSpRows(procName: string, paramNames: string, values: unknown[]): Promise<Record<string, unknown>[]> {
  try {
    const result = await executeDRL<Record<string, unknown>>(procName, buildParams(paramNames, values));
    return result.recordset || [];
  } catch {
    return [];
  }
}

function formatShortTimeOrDate(raw: unknown): string {
  if (!raw) return 'Recent';
  const d = new Date(String(raw));
  if (Number.isNaN(d.getTime())) return String(raw);
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) {
    return d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
  }
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

function formatRelativeTime(raw: unknown): string {
  if (!raw) return 'Recently';
  const d = new Date(String(raw));
  if (Number.isNaN(d.getTime())) return String(raw);
  const diffSec = Math.max(0, Math.floor((Date.now() - d.getTime()) / 1000));
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} min ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} hr ago`;
  if (diffSec < 604800) return `${Math.floor(diffSec / 86400)}d ago`;
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
}

export async function getDashboardSummary({ patId = 0, satId = 0, userId = 0 } = {}) {
  const [
    patients,
    satellites,
    cycles,
    iui,
    ivfTableCnt,
    ivfOutcomeCnt,
    icsiTableCnt,
    etTransferCnt,
    etOutcomeCnt,
    btTransferCnt,
    btOutcomeCnt,
    oocytes,
    embryos,
    cryo,
    witness,
    lockedIuiCnt,
    day1Ivf2pn,
    day1Icsi2pn,
    day2IvfCleaved,
    day2IcsiCleaved,
    day3EtGridCnt,
    day5BtGridCnt,
    day6CryoEtCnt,
    day6CryoBtCnt,
    retrievedCycCnt,
    recentCycRows,
    recentIvfRows,
    recentIcsiRows,
    recentEtRows,
    recentBtRows,
    recentIuiRows,
    recentConsentLogs,
    consumables,
    qrHistory,
    auditLogs,
    satelliteRows,
    recentCycles,
    recentIui,
  ] = await Promise.all([
    safeCount('SELECT COUNT(*) AS cnt FROM PatientMaster'),
    safeCount('SELECT COUNT(*) AS cnt FROM SatelliteMaster'),
    safeCount('SELECT COUNT(*) AS cnt FROM CycOutCome'),
    safeCount('SELECT COUNT(*) AS cnt FROM IUIOutCome'),
    safeCount('SELECT COUNT(*) AS cnt FROM IVF'),
    safeCount('SELECT COUNT(*) AS cnt FROM IVFOutCome'),
    safeCount('SELECT COUNT(*) AS cnt FROM ICSI'),
    safeCount('SELECT COUNT(*) AS cnt FROM ETTransferNote'),
    safeCount('SELECT COUNT(*) AS cnt FROM ETOutCome'),
    safeCount('SELECT COUNT(*) AS cnt FROM BTTransferNote'),
    safeCount('SELECT COUNT(*) AS cnt FROM BTOutCome'),
    safeCount(
      'SELECT ISNULL(SUM(ISNULL(CycMCRDFTLeft, 0) + ISNULL(CycMCRDFTRight, 0)), 0) AS cnt FROM CycMonitoringChartRemDay'
    ),
    safeCount('SELECT (SELECT COUNT(*) FROM CycSurvivalReport) + (SELECT COUNT(*) FROM CycAnalysis) AS cnt'),
    safeCount('SELECT (SELECT COUNT(*) FROM CycSelfSemenFreezing) + (SELECT COUNT(*) FROM SemenDonor) AS cnt'),
    safeCount(
      'SELECT (SELECT COUNT(*) FROM ConsentDownloadLog) + (SELECT COUNT(*) FROM CycOutCome) + (SELECT COUNT(*) FROM CycAnalysis) AS cnt'
    ),
    safeCount('SELECT COUNT(*) AS cnt FROM IUIOutCome WHERE IsLock = 1'),
    safeCount(
      'SELECT ISNULL(SUM(ISNULL(IVFFMetaII2PN,0) + ISNULL(IVFFMetaI2PN,0) + ISNULL(IVFFGV2PN,0)), 0) AS cnt FROM IVF'
    ),
    safeCount(
      'SELECT ISNULL(SUM(ISNULL(ICSIFMetaII2PN,0) + ISNULL(ICSIFMetaI2PN,0) + ISNULL(ICSIFGV2PN,0)), 0) AS cnt FROM ICSI'
    ),
    safeCount(
      'SELECT ISNULL(SUM(ISNULL(IVFFMetaIICleaved,0) + ISNULL(IVFFMetaICleaved,0) + ISNULL(IVFFGVCleaved,0)), 0) AS cnt FROM IVF'
    ),
    safeCount(
      'SELECT ISNULL(SUM(ISNULL(ICSIFMetaIICleaved,0) + ISNULL(ICSIFMetaICleaved,0) + ISNULL(ICSIFGVCleaved,0)), 0) AS cnt FROM ICSI'
    ),
    safeCount('SELECT COUNT(*) AS cnt FROM ETEmbryoDetailsGrid'),
    safeCount('SELECT COUNT(*) AS cnt FROM BTBlastocystDetailsGrid'),
    safeCount('SELECT COUNT(*) AS cnt FROM ETEmbryoDetailsGrid WHERE ETEDAction = 2'),
    safeCount('SELECT COUNT(*) AS cnt FROM BTBlastocystDetailsGrid WHERE BTBDAction = 2'),
    safeCount('SELECT COUNT(DISTINCT LTRIM(RTRIM(CycID))) AS cnt FROM CycMonitoringChartRemDay'),
    safeRows(`
      SELECT TOP 4 c.CycID AS id, c.CycODate AS dt, c.CycOType AS subType, p.PatName AS patientName
      FROM CycOutCome c
      LEFT JOIN PatientMaster p ON p.PatID = c.PatID
      ORDER BY c.CycOID DESC
    `),
    safeRows(`
      SELECT TOP 3 i.CycID AS id, i.IVFCycleDate AS dt, p.PatName AS patientName
      FROM IVF i
      LEFT JOIN PatientMaster p ON p.PatID = i.PatID
      ORDER BY i.IVFDateOfCreation DESC
    `),
    safeRows(`
      SELECT TOP 3 i.CycID AS id, i.ICSICycleDate AS dt, p.PatName AS patientName
      FROM ICSI i
      LEFT JOIN PatientMaster p ON p.PatID = i.PatID
      ORDER BY i.ICSIDateOfCreation DESC
    `),
    safeRows(`
      SELECT TOP 3 e.CycID AS id, e.ETTNDate AS dt, p.PatName AS patientName
      FROM ETTransferNote e
      LEFT JOIN PatientMaster p ON p.PatID = e.PatID
      ORDER BY e.ETTNID DESC
    `),
    safeRows(`
      SELECT TOP 3 b.CycID AS id, b.BTTNDate AS dt, p.PatName AS patientName
      FROM BTTransferNote b
      LEFT JOIN PatientMaster p ON p.PatID = b.PatID
      ORDER BY b.BTTNID DESC
    `),
    safeRows(`
      SELECT TOP 3 u.IUIID AS id, u.IUIODateOfCreation AS dt, p.PatName AS patientName
      FROM IUIOutCome u
      LEFT JOIN PatientMaster p ON p.PatID = u.PatID
      ORDER BY u.IUIOID DESC
    `),
    safeRows('SELECT TOP 5 * FROM ConsentDownloadLog ORDER BY 1 DESC'),
    listConsumableInventory().catch(() => []),
    listQRHistory(8).catch(() => []),
    listTraceabilityAuditLogs().catch(() => []),
    safeSpRows('spSatelliteMasterExtDRL', '@SatID,@QueryIndex', [0, 1]),
    patId
      ? safeSpRows('spCycOutComeExtDRL', '@PatID,@SatID,@QueryIndex,@UserId', [
          Number(patId),
          Number(satId) || 0,
          1,
          Number(userId) || 0,
        ])
      : Promise.resolve([]),
    patId
      ? safeSpRows('spIUIOutComeExtDRL', '@PatID,@SatID,@QueryIndex,@UserId', [
          Number(patId),
          Number(satId) || 0,
          1,
          Number(userId) || 0,
        ])
      : Promise.resolve([]),
  ]);

  const ivf = Math.max(ivfTableCnt, ivfOutcomeCnt);
  const icsi = icsiTableCnt;
  const et = Math.max(etTransferCnt, etOutcomeCnt);
  const bt = Math.max(btTransferCnt, btOutcomeCnt);
  const satelliteCount = satellites || satelliteRows.length;

  // 1. Dynamic Cycle Status Breakdown
  const labInsemCount = ivf + icsi;
  const transferCount = et + bt;
  const retrievedCount = retrievedCycCnt;
  const stimulationCount = Math.max(0, cycles - Math.max(retrievedCount, labInsemCount, transferCount));
  const stageTotal = stimulationCount + retrievedCount + labInsemCount + transferCount;

  const pct = (val: number) => (stageTotal > 0 ? Math.round((val / stageTotal) * 100) : 0);

  const cycleBreakdownItems: DashboardCycleStageItem[] = [
    {
      key: 'stimulation',
      label: 'Stimulation / Active',
      count: stimulationCount,
      pct: pct(stimulationCount),
      color: '#6345A6',
      dotClass: 'bg-[#6345A6]',
    },
    {
      key: 'retrieved',
      label: 'Oocyte Retrieved',
      count: retrievedCount,
      pct: pct(retrievedCount),
      color: '#16a34a',
      dotClass: 'bg-green-600',
    },
    {
      key: 'lab',
      label: 'IVF / ICSI Lab',
      count: labInsemCount,
      pct: pct(labInsemCount),
      color: '#ea580c',
      dotClass: 'bg-orange-600',
    },
    {
      key: 'transfer',
      label: 'ET / BT Transfer',
      count: transferCount,
      pct: pct(transferCount),
      color: '#0284c7',
      dotClass: 'bg-sky-600',
    },
  ];

  // 2. Dynamic Embryo Culturing Stage Counts
  const day1Val = day1Ivf2pn + day1Icsi2pn;
  const day2Val = day2IvfCleaved + day2IcsiCleaved;
  const day3Val = day3EtGridCnt;
  const day5Val = day5BtGridCnt;
  const day6Val = day6CryoEtCnt + day6CryoBtCnt;

  const embryoStages: DashboardEmbryoStageItem[] = [
    { day: 'Day 1', label: '2PN', val: day1Val, colorClass: 'bg-blue-600' },
    { day: 'Day 2', label: 'Cleaved', val: day2Val, colorClass: 'bg-emerald-600' },
    { day: 'Day 3', label: 'ET Grid', val: day3Val, colorClass: 'bg-orange-500' },
    { day: 'Day 5', label: 'Blastocyst', val: day5Val, colorClass: 'bg-[#6345A6]' },
    { day: 'Day 6', label: 'Cryo', val: day6Val, colorClass: 'bg-teal-500' },
  ];

  // 3. Dynamic Lab Schedule / Recent Clinical Queue
  const rawSchedule: Array<DashboardScheduleItem & { sortTs: number }> = [];
  const pushItem = (
    rows: Record<string, unknown>[],
    title: string,
    href: string,
    status: string,
    tone: DashboardScheduleItem['tone'],
    prefix: string
  ) => {
    for (const r of rows) {
      const id = String(r.id || '').trim();
      if (!id) continue;
      const dt = r.dt ? new Date(String(r.dt)) : null;
      const sortTs = dt && !Number.isNaN(dt.getTime()) ? dt.getTime() : 0;
      rawSchedule.push({
        id: `${prefix}-${id}`,
        time: formatShortTimeOrDate(r.dt),
        title,
        patientName: r.patientName ? String(r.patientName).trim() : undefined,
        count: id,
        status,
        href,
        tone,
        sortTs,
      });
    }
  };

  pushItem(recentEtRows, 'Embryo Transfer (ET)', '/et', 'ET Recorded', 'blue', 'et');
  pushItem(recentBtRows, 'Blastocyst Transfer (BT)', '/bt', 'BT Recorded', 'sky', 'bt');
  pushItem(recentIcsiRows, 'ICSI Microinjection', '/icsi', 'Lab Prep', 'purple', 'icsi');
  pushItem(recentIvfRows, 'IVF Insemination', '/ivf', 'Lab Prep', 'emerald', 'ivf');
  pushItem(recentIuiRows, 'IUI Procedure', '/iui', 'IUI Cycle', 'amber', 'iui');
  pushItem(recentCycRows, 'ART Cycle Registration', '/cycle/entry', 'Active Cycle', 'purple', 'cyc');

  rawSchedule.sort((a, b) => b.sortTs - a.sortTs);
  const schedule: DashboardScheduleItem[] = rawSchedule.slice(0, 5).map(({ sortTs: _unused, ...rest }) => rest);

  // 4. Dynamic System & Inventory Notifications
  const notifications: DashboardNotificationItem[] = [];
  const lowStockItems = consumables.filter((item) => item.stockOnHand <= item.reorderLevel);
  for (const item of lowStockItems.slice(0, 2)) {
    notifications.push({
      id: `low-${item.code}`,
      label: `Low Stock: ${item.name}`,
      detail: `Reorder level ${item.reorderLevel} ${item.unitOfMeasure}`,
      badge: `${item.stockOnHand} Left`,
      href: '/inventory',
      tone: 'rose',
    });
  }

  const activeQrCount = qrHistory.filter(
    (q) => q.status === 'IN_PROCESS' || q.status === 'THAWED' || String(q.status) === 'ACTIVE'
  ).length;
  notifications.push({
    id: 'qr-active',
    label: 'QR Tracked Dishes & Straws',
    detail: 'Active specimen barcodes awaiting closure',
    badge: `${activeQrCount} Active`,
    href: '/witness',
    tone: activeQrCount > 0 ? 'indigo' : 'emerald',
  });

  if (lockedIuiCnt > 0) {
    notifications.push({
      id: 'iui-locked',
      label: 'Locked IUI Cycles',
      detail: 'Completed records locked for audit safety',
      badge: `${lockedIuiCnt} Locked`,
      href: '/iui',
      tone: 'amber',
    });
  }

  if (lowStockItems.length === 0) {
    notifications.push({
      id: 'stock-ok',
      label: 'Consumables & Cryo Stock',
      detail: `${consumables.length} tracked lab items within threshold`,
      badge: 'Healthy',
      href: '/inventory',
      tone: 'emerald',
    });
  }

  // 5. Dynamic Witness & Traceability Logs
  const combinedLogs: Array<DashboardWitnessLogItem & { sortTs: number }> = [];

  for (const log of auditLogs.slice(0, 5)) {
    const ts = new Date(log.timestamp).getTime() || 0;
    combinedLogs.push({
      id: `audit-${log.logId}`,
      title: log.eventType.replace(/_/g, ' '),
      subtitle: log.specimenId || log.details,
      timeLabel: formatRelativeTime(log.timestamp),
      operator: log.primaryUser || 'Lab Staff',
      status: log.verificationResult === 'MATCH_OK' ? 'PASSED' : 'WARNING',
      href: '/witness',
      sortTs: ts,
    });
  }

  for (const qr of qrHistory.slice(0, 5)) {
    const ts = new Date(qr.createdAt).getTime() || 0;
    combinedLogs.push({
      id: `qr-${qr.qrId}`,
      title: `${qr.specimenType} QR · ${qr.specimenId}`,
      subtitle: qr.patientName || qr.cycleId,
      timeLabel: formatRelativeTime(qr.createdAt),
      operator: qr.createdBy || 'Embryologist',
      status: 'PASSED',
      href: '/witness',
      sortTs: ts,
    });
  }

  for (const c of recentConsentLogs) {
    const dt = c.DownloadedDate ?? c.GeneratedDate ?? c.CreatedDate;
    const ts = dt ? new Date(String(dt)).getTime() || 0 : 0;
    const pdfName = String(c.GeneratedPDFName ?? c.PdfName ?? 'Consent Form Book');
    combinedLogs.push({
      id: `consent-${String(c.LogID ?? c.ID ?? pdfName)}-${ts}`,
      title: `Consent Audit · ${String(c.UHID ?? 'Book')}`,
      subtitle: pdfName,
      timeLabel: formatRelativeTime(dt),
      operator: String(c.Username ?? 'Admin'),
      status: 'LOGGED',
      href: '/consent',
      sortTs: ts,
    });
  }

  combinedLogs.sort((a, b) => b.sortTs - a.sortTs);
  const witnessLogs: DashboardWitnessLogItem[] = combinedLogs.slice(0, 4).map(({ sortTs: _unused, ...rest }) => rest);

  return {
    kpis: {
      patients,
      satellites: satelliteCount,
      cycles,
      iui,
      ivf,
      icsi,
      et,
      bt,
      oocytes,
      embryos,
      cryo,
      witness,
    },
    recentCycles: recentCycles.slice(0, 8).map((row) => ({
      id: String(row.CycID ?? row.CycleID ?? row.ID ?? ''),
      date: row.CycDateOfCreation ?? row.CycDate ?? row.DateOfCreation ?? null,
      type: String(row.CycType ?? row.CycleType ?? row.Type ?? 'Cycle'),
      outcome: String(row.CycOutCome ?? row.Outcome ?? ''),
      raw: row,
    })),
    recentIui: recentIui.slice(0, 8).map((row) => ({
      id: String(row.IUIID ?? row.IuiID ?? row.ID ?? ''),
      date: row.IUIODateOfCreation ?? row.IUIODate ?? row.DateOfCreation ?? null,
      outcome: String(row.IUIOOutcome ?? row.Outcome ?? ''),
      raw: row,
    })),
    modules: [
      { key: 'iui', label: 'IUI', href: '/iui', count: iui },
      { key: 'cycle', label: 'Cycles', href: '/cycle/entry', count: cycles },
      { key: 'ivf', label: 'IVF', href: '/ivf', count: ivf },
      { key: 'icsi', label: 'ICSI', href: '/icsi', count: icsi },
      { key: 'et', label: 'ET', href: '/et', count: et },
      { key: 'bt', label: 'BT', href: '/bt', count: bt },
    ],
    schedule,
    notifications,
    cycleBreakdown: {
      total: stageTotal > 0 ? stageTotal : cycles,
      items: cycleBreakdownItems,
    },
    embryoStages,
    witnessLogs,
    generatedAt: new Date().toISOString(),
  };
}
