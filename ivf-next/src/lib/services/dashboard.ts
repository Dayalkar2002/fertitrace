import { apiFetch } from '@/lib/api';

export interface DashboardKpis {
  patients: number;
  satellites: number;
  cycles: number;
  iui: number;
  ivf: number;
  icsi?: number;
  et: number;
  bt: number;
  oocytes?: number;
  embryos?: number;
  cryo?: number;
  witness?: number;
}

export interface DashboardModule {
  key: string;
  label: string;
  href: string;
  count: number;
}

export interface DashboardScheduleItem {
  id: string;
  time: string;
  title: string;
  patientName?: string;
  count: string;
  status: string;
  href: string;
  tone: 'emerald' | 'purple' | 'blue' | 'amber' | 'sky';
}

export interface DashboardNotificationItem {
  id: string;
  label: string;
  detail?: string;
  badge: string;
  href: string;
  tone: 'rose' | 'emerald' | 'amber' | 'indigo';
}

export interface DashboardCycleStageItem {
  key: string;
  label: string;
  count: number;
  pct: number;
  color: string;
  dotClass: string;
}

export interface DashboardEmbryoStageItem {
  day: string;
  label: string;
  val: number;
  colorClass: string;
}

export interface DashboardWitnessLogItem {
  id: string;
  title: string;
  subtitle?: string;
  timeLabel: string;
  operator: string;
  status: 'PASSED' | 'WARNING' | 'LOGGED';
  href: string;
}

export interface DashboardSummary {
  kpis: DashboardKpis;
  recentCycles: Array<{ id: string; date: string | null; type: string; outcome: string }>;
  recentIui: Array<{ id: string; date: string | null; outcome: string }>;
  modules: DashboardModule[];
  schedule: DashboardScheduleItem[];
  notifications: DashboardNotificationItem[];
  cycleBreakdown: {
    total: number;
    items: DashboardCycleStageItem[];
  };
  embryoStages: DashboardEmbryoStageItem[];
  witnessLogs: DashboardWitnessLogItem[];
  generatedAt: string;
}

export async function fetchDashboardSummary(
  token: string,
  opts?: { patId?: number; satId?: number }
): Promise<DashboardSummary> {
  const params = new URLSearchParams();
  if (opts?.patId) params.set('patId', String(opts.patId));
  if (opts?.satId) params.set('satId', String(opts.satId));
  const qs = params.toString();
  const res = await apiFetch<{ success: boolean; data: DashboardSummary }>(
    `/dashboard${qs ? `?${qs}` : ''}`,
    {},
    token
  );
  return res.data;
}
