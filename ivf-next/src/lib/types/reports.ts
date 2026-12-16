export type ReportRow = Record<string, unknown>;

export interface ReportSection {
  name: string;
  rows: ReportRow[];
}

export interface IuiReportId {
  iuiId: string;
  label: string;
  indication?: string;
}

export interface IuiSummaryResult {
  iuiId: string;
  indication: string;
  iuiKind: 'Single IUI' | 'Double IUI';
  uterusFlags: string;
  echoPattern: string;
  sections: ReportSection[];
}

export const ART_CYCLE_TYPES = [
  'OP+ET',
  'FET',
  'OF',
  'THO',
  'ER',
  'OD',
  'OR',
] as const;
export type ArtCycleTypeIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export const ART_CYCLE_LABELS: Record<string, string> = {
  'OP+ET': 'OP+ET',
  'FET': 'FET',
  'OF': 'Frozen Oocyte Donor',
  'THO': 'THO+ET',
  'ER': 'ER+ET',
  'OD': 'OD',
  'OR': 'OR+ET',
};

export interface ArtCycleOption {
  id: string;
  label: string;
  cycleId?: string;
  patientName?: string;
  category?: string;
  cycleCode?: string;
  date?: string;
}

export interface ArtCycleSummaryResult {
  cycleId: string;
  type: ArtCycleTypeIndex;
  typeLabel: string;
  title: string;
  sheetTitle: string;
  sheetSubtitle: string;
  hasEmbryoFreezing?: boolean;
  hasOocyteFreezing?: boolean;
  underPreparation?: boolean;
  sections: ReportSection[];
}

export interface QrPatientOption {
  id: number;
  name: string;
}

export type PassbookKind =
  | 'semen-self'
  | 'semen-donor'
  | 'oocytes'
  | 'embryos-self'
  | 'embryos-recipient'
  | 'oocytes-passbook';

export interface SemenSelfSampleRow {
  patId: number;
  patName: string;
  cycSsId: number;
  freezingId: string;
  location: string;
  frozenDate: string;
  validTill: string;
  vol: string;
  sperms: string;
  motility: string;
  progMotility: string;
  discardFlag: boolean;
  thawId: string;
  status: 'Available' | 'Thawed' | 'Discarded';
}

export interface DonorLabOption {
  id: number;
  name: string;
}

export interface SemenFreezeOption {
  freezingId: string;
  creationDate: string;
  validTill: string;
  displayText: string;
}

export interface SemenSelfFreezeResult {
  freezingId: string;
  location: string;
  row: ReportRow;
}

export type ValidTillStatus = 'Expired' | 'Expiring soon' | 'Valid';

export interface SemenValidTillRow {
  patName: string;
  freezingId: string;
  location: string;
  frozenDate: string;
  validTill: string;
  status: ValidTillStatus;
  daysRemaining: number | null;
  vol?: string;
  sperms?: string;
  motility?: string;
}

export interface SemenValidTillResult {
  fromDate: string;
  toDate: string;
  stats: {
    total: number;
    expired: number;
    soon: number;
    valid: number;
  };
  rows: SemenValidTillRow[];
}

export type StatisticsKind = 'fresh-cycles' | 'frozen-cycles' | 'ratios';

export interface StatisticsCycleRow {
  cycId: string;
  patId: number;
  patName: string;
  patAge: string;
  cycleType: string;
  cycleDate: string;
  doctorName: string;
  etCount: number;
  btCount: number;
  outcome: string;
  bhcgDate: string;
  deliveryStatus: string;
}

export interface StatisticsRatioRow {
  qtype: string;
  ratio: string;
  n1: string;
  d1: string;
  n2: string;
  d2: string;
  ntotal: string;
  dtotal: string;
}

export interface StatisticsResult {
  kind: StatisticsKind;
  fromDate: string;
  toDate: string;
  summary: {
    totalCycles: number;
    etTransfers: number;
    pregnantCount: number;
    pregnancyRate: number;
    ongoingOrDelivered: number;
    abortedCount: number;
    meanAge: number;
  };
  cycles: StatisticsCycleRow[];
  ratios: StatisticsRatioRow[];
}

export interface PicturesCycleOption {
  cycId: string;
  cycDate: string;
  cycType: string;
  displayLabel: string;
}

