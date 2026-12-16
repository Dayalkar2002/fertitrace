import { API_URL, apiFetch } from '@/lib/api';
import type {
  IuiAnalysisData,
  IuiFollicularStudyRow,
  IuiFullRecord,
  IuiHsaSourceOption,
  IuiLookups,
  OutcomeDrugItem,
} from '@/lib/types/iui';
import type { SpermLocationDetails, SpermIdOption } from '@/lib/services-server/sperm-id-location.service';

export interface IuiListRow {
  IUIID: string;
  Indication?: string;
  IUIODateOfCreation?: string;
  IUIIDOff?: string | number;
  IUIOPostTreat?: string;
  IUIOAdvice?: string;
  IUIOID?: number;
  IsLock?: boolean | number | string;
  [key: string]: unknown;
}

export async function listIui(token: string, patId: number, satId: number): Promise<IuiListRow[]> {
  const res = await apiFetch<{ success: boolean; data: IuiListRow[] }>(
    `/iui?patId=${patId}&satId=${satId}`,
    {},
    token
  );
  return res.data || [];
}

export async function getIuiLookups(token: string): Promise<IuiLookups> {
  const res = await apiFetch<{ success: boolean; data: IuiLookups }>('/iui?action=lookups', {}, token);
  return res.data;
}

export async function createBlankIui(token: string, patId: number, satId: number): Promise<IuiFullRecord> {
  const res = await apiFetch<{ success: boolean; data: IuiFullRecord }>(
    `/iui?action=blank&patId=${patId}&satId=${satId}`,
    {},
    token
  );
  return res.data;
}

export async function loadIuiFull(
  token: string,
  iuiId: string,
  iuiOId: number,
  patId: number,
  satId: number
): Promise<IuiFullRecord> {
  const res = await apiFetch<{ success: boolean; data: IuiFullRecord }>(
    `/iui/${encodeURIComponent(iuiId)}?patId=${patId}&satId=${satId}&iuiOId=${iuiOId}`,
    {},
    token
  );
  return res.data;
}

export async function getIuiSpermLocations(
  token: string,
  params: {
    spermIdText: string;
    semenType: string;
    patId: number;
    satId: number;
    currentIuiId?: string;
    excludeFreezingId?: string;
  }
): Promise<SpermIdOption[]> {
  const qs = new URLSearchParams({
    action: 'sperm-locations',
    spermIdText: params.spermIdText,
    semenType: params.semenType,
    patId: String(params.patId),
    satId: String(params.satId),
    currentIuiId: params.currentIuiId || '',
    excludeFreezingId: params.excludeFreezingId || '',
  });
  const res = await apiFetch<{ success: boolean; data: SpermIdOption[] }>(`/iui?${qs.toString()}`, {}, token);
  return res.data || [];
}

export async function getIuiLocationDetails(
  token: string,
  id: string,
  spermType: string
): Promise<{ details: SpermLocationDetails | null; frozenDate: string }> {
  const qs = new URLSearchParams({
    action: 'location-details',
    id,
    spermType,
  });
  const res = await apiFetch<{
    success: boolean;
    data: { details: SpermLocationDetails | null; frozenDate: string };
  }>(`/iui?${qs.toString()}`, {}, token);
  return res.data;
}

export async function getIuiHsaSources(
  token: string,
  patId: number,
  satId: number,
  excludeIuiId = ''
): Promise<IuiHsaSourceOption[]> {
  const qs = new URLSearchParams({
    action: 'hsa-sources',
    patId: String(patId),
    satId: String(satId),
    excludeIuiId,
  });
  const res = await apiFetch<{ success: boolean; data: IuiHsaSourceOption[] }>(`/iui?${qs.toString()}`, {}, token);
  return res.data || [];
}

export async function saveIuiFull(
  token: string,
  mode: 'insert' | 'update' | 'delete',
  record: IuiFullRecord
) {
  return apiFetch<{ success: boolean; message: string; data: { iuiId: string } }>(
    '/iui',
    { method: 'POST', body: JSON.stringify({ mode, record }) },
    token
  );
}

export async function saveIuiAnalysisModal(
  token: string,
  payload: {
    iuiId: string;
    iuiIdOff: string;
    iuiDate: string;
    patId: number;
    satId: number;
    isSecond: boolean;
    analysis: IuiAnalysisData;
  }
) {
  return apiFetch<{ success: boolean; message: string }>(
    '/iui?action=save-analysis',
    { method: 'POST', body: JSON.stringify(payload) },
    token
  );
}

export async function deleteIuiFollicleRow(
  token: string,
  payload: {
    patId: number;
    satId: number;
    iuiId: string;
    iuiIdOff: string;
    row: IuiFollicularStudyRow;
  }
) {
  return apiFetch<{ success: boolean; message: string }>(
    '/iui?action=delete-follicle',
    { method: 'POST', body: JSON.stringify(payload) },
    token
  );
}

export async function uploadIuiMicroImage(
  token: string,
  file: File,
  meta: { prefix: string; patId: number; iuiId: string }
): Promise<{ fileName: string; url: string }> {
  const fd = new FormData();
  fd.append('file', file);
  fd.append('prefix', meta.prefix);
  fd.append('patId', String(meta.patId));
  fd.append('iuiId', meta.iuiId || 'new');
  const res = await fetch(`${API_URL}/iui?action=upload-micro`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: fd,
  });
  const json = await res.json();
  if (!res.ok || !json.success) {
    throw new Error(json.message || 'Image upload failed.');
  }
  return json.data;
}

export async function listOutcomeDrugs(token: string): Promise<OutcomeDrugItem[]> {
  const res = await apiFetch<{ success: boolean; data: OutcomeDrugItem[] }>('/iui?action=drugs', {}, token);
  return res.data || [];
}

export async function saveOutcomeDrug(
  token: string,
  drugAction: 'insert' | 'update' | 'delete',
  item: Partial<OutcomeDrugItem>
): Promise<OutcomeDrugItem[]> {
  const res = await apiFetch<{ success: boolean; data: OutcomeDrugItem[] }>(
    '/iui?action=save-drug',
    { method: 'POST', body: JSON.stringify({ drugAction, item }) },
    token
  );
  return res.data || [];
}

export async function unlockIui(
  token: string,
  payload: { patId: number; cycleId: string; patName?: string }
) {
  return apiFetch<{ success: boolean; message: string }>(
    '/iui?action=unlock',
    { method: 'POST', body: JSON.stringify(payload) },
    token
  );
}

export async function lockIui(
  token: string,
  payload: { patId: number; cycleId: string; patName?: string }
) {
  return apiFetch<{ success: boolean; message: string }>(
    '/iui?action=lock',
    { method: 'POST', body: JSON.stringify(payload) },
    token
  );
}

export const ET_CELLER_OPTIONS = [
  { id: 0, name: 'Select' },
  { id: 1, name: '2 Celler' },
  { id: 2, name: '3 Celler' },
  { id: 3, name: '4 Celler' },
  { id: 4, name: '5 Celler' },
  { id: 5, name: '6 Celler' },
  { id: 6, name: '7 Celler' },
  { id: 7, name: '8 Celler' },
  { id: 8, name: '9 Celler' },
  { id: 9, name: '10 Celler' },
  { id: 10, name: 'Multi Celler' },
];

export const BT_EXPANSION_OPTIONS = [
  { id: 0, name: 'Select' },
  { id: 1, name: '1 Blastocoel cavity less than half the volume of the embryo.' },
  { id: 2, name: '2 Blastocoel cavity more than half the volume of the embryo.' },
  { id: 3, name: '3 Full blastocyst, cavity completely filling the embryo.' },
  { id: 4, name: '4 Expanded blastocyst, cavity larger than the embryo, with thinning of the shell.' },
  { id: 5, name: '5 Hatching out of the shell.' },
  { id: 6, name: '6 Hatched out of the shell' },
];

export const BT_ICM_OPTIONS = [
  { id: 0, name: 'Select' },
  { id: 1, name: 'Grade A, Many Cells, tightly packed' },
  { id: 2, name: 'Grade B, Several Cells, loosely grouped' },
  { id: 3, name: 'Grade C, Very few cells' },
];

export const BT_TE_OPTIONS = [
  { id: 0, name: 'Select' },
  { id: 1, name: 'Grade A, Many cells, forming a cohesive layer' },
  { id: 2, name: 'Grade B, Few Cells, forming a loose epithelium' },
  { id: 3, name: 'Grade C, Very few large cells' },
];

export const ET_GRADE_OPTIONS = [
  { id: 0, name: 'Select' },
  { id: 1, name: 'Grade I' },
  { id: 2, name: 'Grade II' },
  { id: 3, name: 'Grade III' },
  { id: 4, name: 'Grade IV' },
];

/** SMART ET.aspx Action list (ET Entry + ICSI location grid). */
export const ET_ACTION_OPTIONS = [
  { id: 0, name: 'Select' },
  { id: 1, name: 'Transfer' },
  { id: 2, name: 'Freeze' },
  { id: 3, name: 'Stuck' },
  { id: 4, name: 'KeepForBlast' },
  { id: 5, name: 'Discard' },
  { id: 7, name: 'DonatedForResearch' },
];

export const MEDIA_OPTIONS = [
  { id: 1, name: 'Kitazato' },
  { id: 2, name: 'Origio' },
  { id: 3, name: 'Cook' },
];

export const PROTOCOL_OPTIONS = [
  { id: 1, name: 'Slow Freezing' },
  { id: 2, name: 'Rapid Freezing' },
  { id: 3, name: 'Vitrification' },
];

export interface EmbryoRow {
  etEdId?: number;
  btBdId?: number;
  donPatId?: number;
  source?: string;
  celler?: number;
  grade?: number;
  teGrade?: number;
  action?: number;
  recipient?: string;
  recipientCycle?: string;
  remark?: string;
  location?: string;
  isNew?: boolean;
}
