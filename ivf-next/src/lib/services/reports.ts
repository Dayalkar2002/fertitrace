import { apiFetch } from '@/lib/api';
import type { MediaPrintData } from '@/lib/types/media';
import type {
  ArtCycleOption,
  ArtCycleSummaryResult,
  DonorLabOption,
  IuiReportId,
  IuiSummaryResult,
  PassbookKind,
  PicturesCycleOption,
  QrPatientOption,
  ReportRow,
  SemenFreezeOption,
  SemenSelfFreezeResult,
  SemenSelfSampleRow,
  SemenValidTillResult,
  StatisticsKind,
  StatisticsResult,
  ValidTillStatus,
} from '@/lib/types/reports';

export type {
  ArtCycleOption,
  ArtCycleSummaryResult,
  DonorLabOption,
  IuiReportId,
  IuiSummaryResult,
  PassbookKind,
  PicturesCycleOption,
  QrPatientOption,
  ReportRow,
  SemenFreezeOption,
  SemenSelfFreezeResult,
  SemenSelfSampleRow,
  SemenValidTillResult,
  StatisticsKind,
  StatisticsResult,
  ValidTillStatus,
};

export async function listIuiReportIds(
  token: string,
  patId: number,
  satId: number
): Promise<IuiReportId[]> {
  const res = await apiFetch<{ success: boolean; data: IuiReportId[] }>(
    `/reports/iui?patId=${patId}&satId=${satId}`,
    {},
    token
  );
  return res.data || [];
}

export async function loadIuiSummary(
  token: string,
  patId: number,
  satId: number,
  iuiId: string,
  label = ''
): Promise<IuiSummaryResult> {
  const qs = new URLSearchParams({
    patId: String(patId),
    satId: String(satId),
    iuiId,
    label,
  });
  const res = await apiFetch<{ success: boolean; data: IuiSummaryResult }>(
    `/reports/iui?${qs.toString()}`,
    {},
    token
  );
  return res.data;
}

export async function listArtCycles(
  token: string,
  patId: number,
  satId: number
): Promise<ArtCycleOption[]> {
  const res = await apiFetch<{ success: boolean; data: ArtCycleOption[] }>(
    `/reports/art-cycle?patId=${patId}&satId=${satId}`,
    {},
    token
  );
  return res.data || [];
}

export async function loadArtCycleSummary(
  token: string,
  cycleId: string,
  overrideType?: number,
  patName?: string
): Promise<ArtCycleSummaryResult> {
  const params = new URLSearchParams({ cycleId });
  if (overrideType !== undefined && overrideType >= 0) {
    params.set('type', String(overrideType));
  }
  if (patName) {
    params.set('patName', patName);
  }
  const res = await apiFetch<{ success: boolean; data: ArtCycleSummaryResult }>(
    `/reports/art-cycle?${params.toString()}`,
    {},
    token
  );
  return res.data;
}

/* -------------------------------------------------------------------------- */
/* Passbooks                                                                  */
/* -------------------------------------------------------------------------- */

export async function fetchPassbookPatients(
  token: string,
  satId = 0
): Promise<QrPatientOption[]> {
  const res = await apiFetch<{ success: boolean; data: QrPatientOption[] }>(
    `/reports/passbook?mode=patients&satId=${satId}`,
    {},
    token
  );
  return res.data || [];
}

export async function fetchSemenSelfSamples(
  token: string,
  patId = 0,
  satId = 0,
  scope: 'self' | 'all' = 'self'
): Promise<SemenSelfSampleRow[]> {
  const res = await apiFetch<{ success: boolean; data: SemenSelfSampleRow[] }>(
    `/reports/passbook?mode=samples&patId=${patId}&satId=${satId}&scope=${scope}`,
    {},
    token
  );
  return res.data || [];
}

export async function fetchDonorPassbookLookups(
  token: string
): Promise<{ donorLabs: DonorLabOption[]; bloodGroups: string[] }> {
  const res = await apiFetch<{
    success: boolean;
    data: { donorLabs: DonorLabOption[]; bloodGroups: string[] };
  }>('/reports/passbook?mode=donor-lookups', {}, token);
  return res.data || { donorLabs: [], bloodGroups: [] };
}

export async function fetchDonorBloodGroups(token: string, donorLabId: number): Promise<string[]> {
  const res = await apiFetch<{ success: boolean; data: string[] }>(
    `/reports/passbook?mode=donor-blood-groups&donorLabId=${donorLabId}`,
    {},
    token
  );
  return res.data || [];
}

export async function loadPassbookReport(
  token: string,
  params: {
    kind: PassbookKind;
    patId?: number;
    satId?: number;
    fromDate?: string;
    toDate?: string;
    donorLabId?: number;
    bloodGroup?: string;
  }
): Promise<ReportRow[]> {
  const qs = new URLSearchParams({
    kind: params.kind,
    patId: String(params.patId ?? -1),
    satId: String(params.satId ?? 0),
  });
  if (params.fromDate) qs.set('fromDate', params.fromDate);
  if (params.toDate) qs.set('toDate', params.toDate);
  if (params.donorLabId !== undefined) qs.set('donorLabId', String(params.donorLabId));
  if (params.bloodGroup) qs.set('bloodGroup', params.bloodGroup);

  const res = await apiFetch<{ success: boolean; data: ReportRow[] }>(
    `/reports/passbook?${qs.toString()}`,
    {},
    token
  );
  return res.data || [];
}

/* -------------------------------------------------------------------------- */
/* Andrology: Semen Self Freeze & Valid Till                                  */
/* -------------------------------------------------------------------------- */

export async function listSemenFreezeIds(
  token: string,
  patId: number,
  satId: number
): Promise<SemenFreezeOption[]> {
  const res = await apiFetch<{ success: boolean; data: SemenFreezeOption[] }>(
    `/reports/andrology/semen-freeze?patId=${patId}&satId=${satId}`,
    {},
    token
  );
  return res.data || [];
}

export async function loadSemenFreezeSummary(
  token: string,
  patId: number,
  satId: number,
  freezingId: string
): Promise<SemenSelfFreezeResult | null> {
  const qs = new URLSearchParams({
    patId: String(patId),
    satId: String(satId),
    freezingId,
  });
  const res = await apiFetch<{ success: boolean; data: SemenSelfFreezeResult | null }>(
    `/reports/andrology/semen-freeze?${qs.toString()}`,
    {},
    token
  );
  return res.data;
}

export async function loadSemenValidTill(
  token: string,
  fromDate: string,
  toDate: string,
  satId = 0
): Promise<SemenValidTillResult> {
  const qs = new URLSearchParams({
    fromDate,
    toDate,
    satId: String(satId),
  });
  const res = await apiFetch<{ success: boolean; data: SemenValidTillResult }>(
    `/reports/andrology/valid-till?${qs.toString()}`,
    {},
    token
  );
  return res.data;
}

/* -------------------------------------------------------------------------- */
/* Statistics & Pictures                                                      */
/* -------------------------------------------------------------------------- */

export async function loadStatistics(
  token: string,
  kind: StatisticsKind,
  fromDate: string,
  toDate: string,
  satId = 0
): Promise<StatisticsResult> {
  const qs = new URLSearchParams({
    kind,
    fromDate,
    toDate,
    satId: String(satId),
  });
  const res = await apiFetch<{ success: boolean; data: StatisticsResult }>(
    `/reports/statistics?${qs.toString()}`,
    {},
    token
  );
  return res.data;
}

export async function listPicturesCycles(
  token: string,
  patId: number,
  satId: number
): Promise<PicturesCycleOption[]> {
  const res = await apiFetch<{ success: boolean; data: PicturesCycleOption[] }>(
    `/reports/pictures?patId=${patId}&satId=${satId}`,
    {},
    token
  );
  return res.data || [];
}

export async function loadPicturesPrintData(
  token: string,
  patId: number,
  satId: number,
  cycId: string
): Promise<MediaPrintData> {
  const qs = new URLSearchParams({
    patId: String(patId),
    satId: String(satId),
    cycId,
  });
  const res = await apiFetch<{ success: boolean; data: MediaPrintData }>(
    `/reports/pictures?${qs.toString()}`,
    {},
    token
  );
  return res.data;
}
