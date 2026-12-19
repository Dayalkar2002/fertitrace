'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { ModuleAlerts, PatientRequired, usePatientIds } from '@/components/clinical/clinical-shared';
import { IuiAnalysisModal } from '@/components/iui/iui-analysis-modal';
import { IuiFollicleModal } from '@/components/iui/iui-follicle-modal';
import { IuiPrescriptionModal } from '@/components/iui/iui-prescription-modal';
import { useAuth } from '@/contexts/auth-context';
import { ApiError } from '@/lib/api';
import { createEmptyAnalysis, resolveIuiIndicationFlow } from '@/lib/iui-flow';
import {
  createBlankIui,
  deleteIuiFollicleRow,
  getIuiLookups,
  loadIuiFull,
  saveIuiFull,
  unlockIui,
} from '@/lib/services/iui';
import type {
  IuiAnalysisData,
  IuiFullRecord,
  IuiLookupItem,
  IuiLookups,
} from '@/lib/types/iui';

type IuiTabKey = 'uterus' | 'follicular' | 'analysis' | 'procedure' | 'outcome';

const TABS: Array<{ key: IuiTabKey; step: string; label: string }> = [
  { key: 'uterus', step: '1', label: 'Uterus & Ovaries' },
  { key: 'follicular', step: '2', label: 'Follicular Study' },
  { key: 'analysis', step: '3', label: 'Analysis' },
  { key: 'procedure', step: '4', label: 'Procedure Details' },
  { key: 'outcome', step: '5', label: 'Outcome' },
];

const STIMULATION_TYPES = [
  { value: 0, label: 'CC + HCG' },
  { value: 1, label: 'GnRha + HMG + HCG' },
  { value: 2, label: 'Natural Cycle' },
  { value: 3, label: 'CC + HMG + HCG' },
  { value: 4, label: 'Rfsh + HCG' },
  { value: 5, label: 'Natural Cycle + HCG' },
];

const FINDINGS_CHECKBOXES = [
  { key: 'findingIdiopathic', label: 'Idiopathic' },
  { key: 'findingEjaculatoryFailure', label: 'Ejaculatory Failure' },
  { key: 'findingCervicalMucus', label: 'Cervical Mucus Hostility' },
  { key: 'findingEndometriosis', label: 'Endometriosis' },
  { key: 'findingOvulatoryDysfunction', label: 'Ovulatory Dysfunction' },
  { key: 'findingImmunological', label: 'Immunological Infertility' },
  { key: 'findingMaleSubfertility', label: 'Male Subfertility' },
] as const;

const MALE_SUBFERTILITY_OPTIONS = [
  { value: 0, label: 'Oligo' },
  { value: 1, label: 'Moderate OAT' },
  { value: 2, label: 'Terato 1(5-8% Normal)' },
  { value: 3, label: 'Asthero' },
  { value: 4, label: 'Sever OAT' },
  { value: 5, label: 'Terato 1(0-4% Normal)' },
];

const EMPTY_LOOKUPS: IuiLookups = {
  indication: [],
  spermId: [],
  collProb: [],
  contamination: [],
  labOperator: [],
  method: [],
  appearance: [],
  colour: [],
  viscosity: [],
  liquefaction: [],
  fructose: [],
  linearity: [],
  catheter: [],
  doneBy: [],
  finding: [],
  termination: [],
  iuiMedia: [],
  centrifugation: [],
};

const today = () => new Date().toISOString().slice(0, 10);
const inputCls =
  'mt-0.5 h-7 w-full rounded-lg border border-slate-200 bg-slate-50/50 px-2 text-xs text-slate-800 transition focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/15 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500';
const textareaCls =
  'mt-0.5 w-full rounded-lg border border-slate-200 bg-slate-50/50 px-2.5 py-1 text-xs text-slate-800 transition focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/15 disabled:cursor-not-allowed disabled:bg-slate-100';
const labelCls = 'block text-[11px] font-semibold text-slate-600 leading-tight';

const pillCls = (active: boolean, tone: 'indigo' | 'teal' | 'emerald' | 'rose' = 'indigo') => {
  if (!active) {
    return 'inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-200 bg-slate-50/70 px-2 py-1 text-[11px] font-medium text-slate-700 transition hover:border-slate-300 hover:bg-white';
  }
  const tones = {
    indigo: 'border-indigo-500 bg-indigo-50 text-indigo-800 shadow-2xs',
    teal: 'border-teal-500 bg-teal-50 text-teal-800 shadow-2xs',
    emerald: 'border-emerald-500 bg-emerald-50 text-emerald-800 shadow-2xs',
    rose: 'border-rose-400 bg-rose-50 text-rose-800 shadow-2xs',
  };
  return `inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-semibold transition ${tones[tone]}`;
};

function findByText(options: IuiLookupItem[], needle: string): IuiLookupItem | undefined {
  const n = needle.toLowerCase();
  return options.find((o) => o.name.toLowerCase().includes(n));
}

function formatDateLabel(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

function SectionCard({
  title,
  subtitle,
  accent = 'indigo',
  rightSlot,
  className = '',
  children,
}: {
  title: string;
  subtitle?: string;
  accent?: 'indigo' | 'teal' | 'violet' | 'emerald';
  rightSlot?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  const dotColors = {
    indigo: 'bg-indigo-500',
    teal: 'bg-teal-500',
    violet: 'bg-ferti-purple',
    emerald: 'bg-emerald-500',
  };
  return (
    <section
      className={`overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-2xs ${className}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/80 px-3 py-1.5">
        <div className="flex items-center gap-1.5">
          <span className={`h-1.5 w-1.5 rounded-full ${dotColors[accent]}`} />
          <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-800">{title}</h2>
          {subtitle && <span className="text-[10px] font-medium text-slate-400">· {subtitle}</span>}
        </div>
        {rightSlot}
      </div>
      <div className="p-2.5">{children}</div>
    </section>
  );
}

function AnalysisSummaryCard({
  title,
  pairName,
  analysis,
  lookups,
  disabled,
  onOpenModal,
}: {
  title: string;
  pairName: string;
  analysis: IuiAnalysisData;
  lookups: IuiLookups;
  disabled?: boolean;
  onOpenModal: () => void;
}) {
  const lookupName = (list: IuiLookupItem[], id: number, fallback: string) =>
    fallback || list.find((x) => x.id === id)?.name || '—';

  const highlights: Array<{ label: string; value: string; tone: string }> = [
    { label: 'Total Sperms', value: `${analysis.bSperms || 0} M/ml`, tone: 'bg-indigo-50 text-indigo-800 border-indigo-200/70' },
    { label: 'Total Motility', value: `${analysis.bMotility || 0}%`, tone: 'bg-teal-50 text-teal-800 border-teal-200/70' },
    { label: 'Prog. Motility', value: `${analysis.bProgMotility || 0}%`, tone: 'bg-emerald-50 text-emerald-800 border-emerald-200/70' },
    { label: 'Normomorphs', value: `${analysis.normomorphs1 || 0}%`, tone: 'bg-violet-50 text-violet-800 border-violet-200/70' },
  ];

  const rows: Array<[string, string]> = [
    ['Date', formatDateLabel(analysis.date)],
    ['Name', pairName],
    ['Abstinence', `${analysis.abstinence || 0} Days`],
    ['Sperm ID', lookupName(lookups.spermId, analysis.spermId, analysis.spermName)],
    ['Lab Operator', lookupName(lookups.labOperator, analysis.labOptId, analysis.labOptName)],
    ['Collection Problem', lookupName(lookups.collProb, analysis.collProbId, analysis.collProbName)],
    ['Method', lookupName(lookups.method, analysis.mtdId, analysis.mtdName)],
    ['Contamination', lookupName(lookups.contamination, analysis.contaminationId, analysis.contaminationName)],
    ['Agglutination', analysis.agglutination || '—'],
    ['Antibodies', analysis.antibodies || '—'],
    ['Velocity', `${analysis.velocity || 0} r/Sec`],
    ['Linearity', lookupName(lookups.linearity, analysis.linId, analysis.linName)],
    ['Round Cell', String(analysis.bRCell || 0)],
  ];

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-gradient-to-r from-slate-900 to-indigo-950 px-4 py-3 text-white">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider">{title}</span>
          <p className="mt-0.5 text-[11px] text-slate-300">{pairName}</p>
        </div>
        <div className="flex items-center gap-2">
          {analysis.freezingId && (
            <span className="rounded-lg bg-white/15 px-2.5 py-1 font-mono text-[10px] font-bold text-indigo-100">
              Vial: {analysis.freezingId}
            </span>
          )}
          <button
            type="button"
            disabled={disabled}
            onClick={onOpenModal}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-500 px-3 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M12 20h9" />
              <path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4 12.5-12.5z" />
            </svg>
            Open Analysis
          </button>
        </div>
      </div>

      {/* Quick Semen KPI Strip */}
      <div className="grid grid-cols-2 gap-2 border-b border-slate-100 bg-slate-50/60 p-3 sm:grid-cols-4">
        {highlights.map((h) => (
          <div key={h.label} className={`rounded-xl border px-2.5 py-2 ${h.tone}`}>
            <div className="text-[10px] font-semibold uppercase tracking-wide opacity-80">{h.label}</div>
            <div className="mt-0.5 text-sm font-bold">{h.value}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 divide-y divide-slate-100 text-xs sm:grid-cols-2 sm:divide-y-0">
        {rows.map(([k, v]) => (
          <div
            key={k}
            className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-2 odd:sm:border-r odd:sm:border-slate-100"
          >
            <span className="font-medium text-slate-500">{k}</span>
            <span className="text-right font-semibold text-slate-800">{v}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function IuiEntryForm({ iuiId }: { iuiId?: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { token } = useAuth();
  const { patId, satId, patientName, ready, selectedPatient } = usePatientIds();

  const isNew = !iuiId || iuiId === 'new';
  const isDeleteMode = searchParams.get('mode') === 'delete';
  const iuiOIdParam = Number(searchParams.get('iuiOId') || 0);

  const [activeTab, setActiveTab] = useState<IuiTabKey>('uterus');
  const [lookups, setLookups] = useState<IuiLookups>(EMPTY_LOOKUPS);
  const [record, setRecord] = useState<IuiFullRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Modals
  const [follicleModalOpen, setFollicleModalOpen] = useState(false);
  const [editingFollicleIdx, setEditingFollicleIdx] = useState<number | null>(null);
  const [analysisModalIdx, setAnalysisModalIdx] = useState<1 | 2 | null>(null);
  const [prescriptionOpen, setPrescriptionOpen] = useState(false);

  const loadAll = useCallback(async () => {
    if (!token || !ready) return;
    setLoading(true);
    setError('');
    try {
      const [lkp, data] = await Promise.all([
        getIuiLookups(token),
        isNew
          ? createBlankIui(token, patId, satId)
          : loadIuiFull(token, iuiId!, iuiOIdParam, patId, satId),
      ]);
      setLookups(lkp);
      setRecord({
        ...data,
        patName: data.patName || patientName || '',
        patHusbName: data.patHusbName || selectedPatient?.partner || '',
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load IUI record.');
    } finally {
      setLoading(false);
    }
  }, [token, ready, isNew, iuiId, iuiOIdParam, patId, satId, patientName, selectedPatient?.partner]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const uterusIndicationText = useMemo(() => {
    if (!record) return '';
    const item = lookups.indication.find((x) => x.id === record.uterusOvaries.indicationId);
    return item?.name || record.uterusOvaries.indicationName || '';
  }, [record, lookups.indication]);

  const flow = useMemo(
    () => resolveIuiIndicationFlow(uterusIndicationText),
    [uterusIndicationText]
  );

  function applyIndicationFlowToRecord(nextIndicationId: number, prev: IuiFullRecord): IuiFullRecord {
    const indObj = lookups.indication.find((x) => x.id === nextIndicationId);
    const indText = indObj?.name || '';
    const nextFlow = resolveIuiIndicationFlow(indText);

    const updated: IuiFullRecord = {
      ...prev,
      uterusOvaries: {
        ...prev.uterusOvaries,
        indicationId: nextIndicationId,
        indicationName: indText,
      },
    };

    if (!nextFlow.lockAnalysis) return updated;

    if (!nextFlow.analysisNeeded) {
      updated.analysis1 = { ...updated.analysis1, type: 2 };
      return updated;
    }

    updated.summaryMode = nextFlow.summaryKey === 'NONE' ? '0' : nextFlow.summaryKey;

    const patchAnalysis = (a: IuiAnalysisData): IuiAnalysisData => {
      const next = { ...a };
      next.type = nextFlow.popupTypeValue;
      if (nextIndicationId > 0) {
        next.indicationId = nextIndicationId;
        next.indicationName = indText;
      }
      if (nextFlow.spermIdKey) {
        const spermOpt = findByText(lookups.spermId, nextFlow.spermIdKey);
        if (spermOpt) {
          next.spermId = spermOpt.id;
          next.spermName = spermOpt.name;
        }
      }
      if (nextFlow.semenTypeKey) {
        next.semenType = nextFlow.semenTypeKey;
      }
      if (!nextFlow.idLocationNeeded) {
        next.freezingId = '';
        next.frozenDate = '';
      }
      return next;
    };

    updated.analysis1 = patchAnalysis(updated.analysis1);
    if (nextFlow.isDouble) {
      updated.analysis2 = patchAnalysis(updated.analysis2);
    }
    return updated;
  }

  async function handleUnlock() {
    if (!token || !record?.iuiId) return;
    setError('');
    setSuccess('');
    try {
      const res = await unlockIui(token, { patId, cycleId: record.iuiId, patName: patientName });
      setSuccess(res.message);
      setRecord((r) => (r ? { ...r, isLock: false } : r));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to unlock cycle.');
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!token || !ready || !record) return;
    if (record.isLock && !isDeleteMode) {
      setError('This cycle is locked. Unlock it from the IUI list or above before saving.');
      return;
    }
    if (
      isDeleteMode &&
      !confirm(`Delete IUI record ${record.iuiId}? This will remove all tabs and release any thawed vials.`)
    ) {
      return;
    }

    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const mode = isDeleteMode ? 'delete' : isNew ? 'insert' : 'update';
      await saveIuiFull(token, mode, record);
      const status = isDeleteMode ? 'deleted' : isNew ? 'saved' : 'updated';
      router.push(`/iui?status=${status}`);
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : 'Failed to save IUI record.');
    } finally {
      setSaving(false);
    }
  }

  if (loading && !record) {
    return (
      <PatientRequired>
        <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-card">
          <div className="flex items-center gap-3 text-sm font-medium text-slate-600">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
            Loading IUI entry module…
          </div>
        </div>
      </PatientRequired>
    );
  }

  if (!record) {
    return (
      <PatientRequired>
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
          <ModuleAlerts error={error || 'Unable to load IUI record.'} />
          <Link href="/iui" className="text-sm font-semibold text-indigo-600 hover:underline">
            ← Back to IUI List
          </Link>
        </div>
      </PatientRequired>
    );
  }

  const uo = record.uterusOvaries;
  const pd = record.procedureDetails;
  const oc = record.outcome;
  const showDoubleAnalysis = record.summaryMode === '1' || flow.isDouble;
  const patDisplayName = `${record.patName || patientName} H/O ${record.patHusbName || selectedPatient?.partner || '—'}`;
  const husbDisplayName = `${record.patHusbName || selectedPatient?.partner || 'Husband'} H/O ${record.patName || patientName}`;
  const card1Title =
    record.summaryMode === 'SQA'
      ? 'SQA'
      : record.summaryMode === 'HSA'
      ? 'HSA'
      : showDoubleAnalysis
      ? 'IUI-A (1st)'
      : 'Single I.U.I';

  const patchUo = (partial: Partial<typeof uo>) =>
    setRecord((r) => (r ? { ...r, uterusOvaries: { ...r.uterusOvaries, ...partial } } : r));

  const patchPd = (partial: Partial<typeof pd>) =>
    setRecord((r) => (r ? { ...r, procedureDetails: { ...r.procedureDetails, ...partial } } : r));

  const patchOc = (partial: Partial<typeof oc>) =>
    setRecord((r) => (r ? { ...r, outcome: { ...r.outcome, ...partial } } : r));

  function handleFindingCheckbox(key: (typeof FINDINGS_CHECKBOXES)[number]['key'], checked: boolean) {
    if (!record) return;
    const nextUo = { ...record.uterusOvaries, [key]: checked };
    const selectedLabels = FINDINGS_CHECKBOXES.filter((f) => nextUo[f.key]).map((f) => f.label);
    nextUo.findingsIndications = selectedLabels.length ? `${selectedLabels.join(',')},` : '';
    setRecord({ ...record, uterusOvaries: nextUo });
  }

  async function handleFollicleDelete(idx: number) {
    if (!record) return;
    const row = record.follicularRows[idx];
    if (row.iuifsId > 0 && token && record.iuiId) {
      try {
        await deleteIuiFollicleRow(token, {
          patId,
          satId,
          iuiId: record.iuiId,
          iuiIdOff: record.iuiIdOff,
          row,
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to delete follicular row.');
        return;
      }
    }
    setRecord((r) =>
      r ? { ...r, follicularRows: r.follicularRows.filter((_, i) => i !== idx) } : r
    );
  }

  const activeTabIndex = TABS.findIndex((t) => t.key === activeTab);

  return (
    <PatientRequired>
      <div className="space-y-2">
        {/* Compact Header + Stepper Card */}
        <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-600 to-ferti-purple text-white">
                <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" />
                  <rect x="9" y="3" width="6" height="4" rx="1" />
                  <path d="M12 11v6M9 14h6" />
                </svg>
              </div>
              <h1 className="text-sm font-bold text-slate-900">
                Intrauterine Insemination (IUI)
              </h1>
              {isDeleteMode ? (
                <span className="rounded-full bg-rose-50 border border-rose-200 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                  Delete Mode
                </span>
              ) : record.isLock ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                  Locked
                </span>
              ) : (
                <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                  {isNew ? 'New Cycle' : 'Editable'}
                </span>
              )}
              {uterusIndicationText && (
                <span className="rounded-full bg-teal-50 border border-teal-200 px-2 py-0.5 text-[10px] font-semibold text-teal-800">
                  {uterusIndicationText}
                </span>
              )}
              <span className="hidden sm:inline text-slate-300">|</span>
              <Link
                href="/iui"
                className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-700 hover:underline"
              >
                ← IUI List
              </Link>
              <span className="hidden md:inline text-[11px] text-slate-500">
                · <strong className="text-slate-700">{patDisplayName}</strong>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {!isNew && record.iuiId && (
                <Link
                  href="/reports/andrology/iui"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Summary Report
                </Link>
              )}
              {record.isLock && (
                <button
                  type="button"
                  onClick={() => void handleUnlock()}
                  className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-amber-600"
                >
                  Unlock Cycle
                </button>
              )}
            </div>
          </div>

          {/* Stepper Navigation + Cycle Metadata Bar */}
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2">
            <nav className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100/80 p-0.5">
              {TABS.map((tab) => {
                const active = activeTab === tab.key;
                const badge =
                  tab.key === 'follicular' && record.follicularRows.length > 0
                    ? String(record.follicularRows.length)
                    : null;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setActiveTab(tab.key)}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                      active
                        ? 'bg-indigo-600 text-white shadow-2xs'
                        : 'text-slate-600 hover:bg-white hover:text-slate-900'
                    }`}
                  >
                    <span
                      className={`inline-flex h-3.5 w-3.5 items-center justify-center rounded-full text-[9px] font-bold ${
                        active ? 'bg-white/20 text-white' : 'bg-slate-200/80 text-slate-600'
                      }`}
                    >
                      {tab.step}
                    </span>
                    <span>{tab.label}</span>
                    {badge && (
                      <span
                        className={`rounded-full px-1.5 text-[9px] font-bold ${
                          active ? 'bg-white/20 text-white' : 'bg-indigo-100 text-indigo-700'
                        }`}
                      >
                        {badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              {record.iuiId && (
                <div className="rounded-md border border-indigo-200/80 bg-indigo-50 px-2 py-1 font-mono font-bold text-indigo-700">
                  ID: {record.iuiId}
                </div>
              )}
              <label className="flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50/70 px-2 py-0.5 font-semibold text-slate-600">
                <span>Cycle</span>
                <input
                  value={record.iuiIdOff}
                  onChange={(e) => setRecord((r) => (r ? { ...r, iuiIdOff: e.target.value } : r))}
                  className="h-5 w-12 rounded border border-slate-200 bg-white px-1.5 text-[11px] font-bold text-slate-800 focus:border-indigo-500 focus:outline-none"
                />
              </label>
              <label className="flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50/70 px-2 py-0.5 font-semibold text-slate-600">
                <span>Date</span>
                <input
                  type="date"
                  value={record.iuiDate}
                  onChange={(e) => setRecord((r) => (r ? { ...r, iuiDate: e.target.value } : r))}
                  className="h-5 rounded border border-slate-200 bg-white px-1.5 text-[11px] font-semibold text-slate-800 focus:border-indigo-500 focus:outline-none"
                />
              </label>
            </div>
          </div>
        </div>

        <ModuleAlerts error={error} success={success} />

        {record.isLock && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-[11px] font-medium text-amber-900">
            <span>
              This IUI cycle is currently locked. Click <strong>Unlock Cycle</strong> above to make edits.
            </span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-2">
          {/* TAB 1: UTERUS & OVARIES */}
          {activeTab === 'uterus' && (
            <div className="grid grid-cols-1 gap-2 lg:grid-cols-2">
              <SectionCard title="Uterus Assessment" accent="indigo">
                <div className="space-y-2">
                  <div>
                    <span className={labelCls}>Uterus Position &amp; Status</span>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {[
                        { key: 'uterusNotSeen', label: 'Not Seen' },
                        { key: 'uterusNormal', label: 'Normal' },
                        { key: 'uterusEnlargedAvaf', label: 'Enlarged & AVAF' },
                        { key: 'uterusRf', label: 'RF' },
                        { key: 'uterusRv', label: 'RV' },
                      ].map((item) => {
                        const checked = Boolean(uo[item.key as keyof typeof uo]);
                        return (
                          <label key={item.key} className={pillCls(checked, 'indigo')}>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => patchUo({ [item.key]: e.target.checked })}
                              className="h-3 w-3 accent-indigo-600"
                            />
                            {item.label}
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <span className={labelCls}>Echo Pattern</span>
                    <div className="mt-1 flex flex-wrap gap-1">
                      <label className={pillCls(uo.echoHomogeneous, 'teal')}>
                        <input
                          type="checkbox"
                          checked={uo.echoHomogeneous}
                          onChange={(e) => patchUo({ echoHomogeneous: e.target.checked })}
                          className="h-3 w-3 accent-teal-600"
                        />
                        Homogeneous
                      </label>
                      <label className={pillCls(uo.echoHeterogeneous, 'teal')}>
                        <input
                          type="checkbox"
                          checked={uo.echoHeterogeneous}
                          onChange={(e) => patchUo({ echoHeterogeneous: e.target.checked })}
                          className="h-3 w-3 accent-teal-600"
                        />
                        Heterogeneous
                      </label>
                    </div>
                  </div>

                  <div className="grid gap-2 sm:grid-cols-2">
                    <label className={labelCls}>
                      Uterine Measurement (L × B × T Cms)
                      <input
                        value={uo.uterineMeasurement}
                        onChange={(e) => patchUo({ uterineMeasurement: e.target.value })}
                        placeholder="e.g. 7.2 × 4.5 × 3.8"
                        className={inputCls}
                      />
                    </label>
                    <label className={labelCls}>
                      Focal Lesion
                      <input
                        value={uo.focalLesion}
                        onChange={(e) => patchUo({ focalLesion: e.target.value })}
                        placeholder="None / details"
                        className={inputCls}
                      />
                    </label>
                    <label className={labelCls}>
                      Endometrial Echo
                      <input
                        value={uo.endometrialEcho}
                        onChange={(e) => patchUo({ endometrialEcho: e.target.value })}
                        placeholder="e.g. Trilaminar / 8mm"
                        className={inputCls}
                      />
                    </label>
                    <label className={labelCls}>
                      Indication
                      <select
                        value={uo.indicationId}
                        onChange={(e) => {
                          const nextId = Number(e.target.value) || 0;
                          setRecord((prev) => (prev ? applyIndicationFlowToRecord(nextId, prev) : prev));
                        }}
                        className={inputCls}
                      >
                        <option value={0}>Select indication…</option>
                        {lookups.indication.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {opt.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                </div>
              </SectionCard>

              <div className="space-y-2">
                <SectionCard title="Ovaries" accent="teal">
                  <div className="grid gap-2 sm:grid-cols-3">
                    <label className={labelCls}>
                      Right Size (Cms)
                      <input
                        type="number"
                        step="0.1"
                        value={uo.ovarySizeRt}
                        onChange={(e) => patchUo({ ovarySizeRt: Number(e.target.value) || 0 })}
                        className={inputCls}
                      />
                    </label>
                    <label className={labelCls}>
                      Left Size (Cms)
                      <input
                        type="number"
                        step="0.1"
                        value={uo.ovarySizeLt}
                        onChange={(e) => patchUo({ ovarySizeLt: Number(e.target.value) || 0 })}
                        className={inputCls}
                      />
                    </label>
                    <label className={labelCls}>
                      Echo Pattern
                      <input
                        value={uo.ovaryEchoPattern}
                        onChange={(e) => patchUo({ ovaryEchoPattern: e.target.value })}
                        placeholder="Normal / PCO"
                        className={inputCls}
                      />
                    </label>
                  </div>
                </SectionCard>

                <SectionCard title="Type of Stimulation" accent="violet">
                  <div className="space-y-2">
                    <div>
                      <span className={labelCls}>Protocol</span>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {STIMULATION_TYPES.map((st) => {
                          const active = uo.stimulationType === st.value;
                          return (
                            <label key={st.value} className={pillCls(active, 'indigo')}>
                              <input
                                type="radio"
                                name="iuiStimType"
                                checked={active}
                                onChange={() => patchUo({ stimulationType: st.value })}
                                className="h-3 w-3 accent-indigo-600"
                              />
                              {st.label}
                            </label>
                          );
                        })}
                      </div>
                    </div>

                    <div className="grid gap-2 sm:grid-cols-3">
                      <label className={labelCls}>
                        L.M.P.
                        <input
                          type="date"
                          value={uo.lmp}
                          onChange={(e) => patchUo({ lmp: e.target.value })}
                          className={inputCls}
                        />
                      </label>
                      <label className={labelCls}>
                        No. of Days
                        <input
                          type="number"
                          step="0.5"
                          value={uo.noOfDays}
                          onChange={(e) => patchUo({ noOfDays: Number(e.target.value) || 0 })}
                          className={inputCls}
                        />
                      </label>
                      <label className={labelCls}>
                        Remarks
                        <input
                          value={uo.stimRemarks}
                          onChange={(e) => patchUo({ stimRemarks: e.target.value })}
                          placeholder="Optional remarks"
                          className={inputCls}
                        />
                      </label>
                    </div>

                    <label className={labelCls}>
                      Medication
                      <input
                        value={uo.medication}
                        onChange={(e) => patchUo({ medication: e.target.value })}
                        placeholder="Dosage & medication plan"
                        className={inputCls}
                      />
                    </label>
                  </div>
                </SectionCard>
              </div>

              <SectionCard title="Clinical Findings & Indications" accent="emerald" className="lg:col-span-2">
                <div className="space-y-2">
                  <div className="flex flex-wrap gap-1">
                    {FINDINGS_CHECKBOXES.map((f) => {
                      const checked = Boolean(uo[f.key]);
                      return (
                        <label key={f.key} className={pillCls(checked, 'teal')}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => handleFindingCheckbox(f.key, e.target.checked)}
                            className="h-3 w-3 accent-teal-600"
                          />
                          {f.label}
                        </label>
                      );
                    })}
                  </div>

                  {uo.findingMaleSubfertility && (
                    <div className="rounded-lg border border-indigo-200 bg-indigo-50/60 p-2">
                      <span className="text-[10px] font-bold uppercase tracking-wide text-indigo-800">
                        Male Subfertility Classification
                      </span>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {MALE_SUBFERTILITY_OPTIONS.map((opt) => {
                          const active = uo.maleSubfertilityOpt === opt.value;
                          return (
                            <label key={opt.value} className={pillCls(active, 'indigo')}>
                              <input
                                type="radio"
                                name="maleSubOpt"
                                checked={active}
                                onChange={() => patchUo({ maleSubfertilityOpt: opt.value })}
                                className="h-3 w-3 accent-indigo-600"
                              />
                              {opt.label}
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="grid gap-2 md:grid-cols-2">
                    <label className={labelCls}>
                      Associated Findings
                      <textarea
                        rows={1}
                        value={uo.associatedFindings}
                        onChange={(e) => patchUo({ associatedFindings: e.target.value })}
                        placeholder="Add associated clinical findings…"
                        className={textareaCls}
                      />
                    </label>
                    <label className={labelCls}>
                      Indications Summary
                      <textarea
                        rows={1}
                        value={uo.findingsIndications}
                        onChange={(e) => patchUo({ findingsIndications: e.target.value })}
                        placeholder="Auto-populated from selected findings or custom…"
                        className={textareaCls}
                      />
                    </label>
                  </div>
                </div>
              </SectionCard>
            </div>
          )}

          {/* TAB 2: FOLLICULAR STUDY */}
          {activeTab === 'follicular' && (
            <div className="space-y-3">
              <SectionCard
                title="Follicular Study Monitoring"
                subtitle={`${record.follicularRows.length} scan${record.follicularRows.length === 1 ? '' : 's'}`}
                accent="indigo"
                rightSlot={
                  <button
                    type="button"
                    onClick={() => {
                      setEditingFollicleIdx(null);
                      setFollicleModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-ferti-purple px-3.5 py-1.5 text-xs font-bold text-white shadow-xs transition hover:opacity-95"
                  >
                    <span>+ Add Scan Entry</span>
                  </button>
                }
              >
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="min-w-full text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50 text-left text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="px-3 py-2.5">Date</th>
                        <th className="px-3 py-2.5">Day</th>
                        <th className="px-3 py-2.5">Endo (mm)</th>
                        <th className="px-3 py-2.5">CX Mucus</th>
                        <th className="px-3 py-2.5">Lt Follicle Readings</th>
                        <th className="px-3 py-2.5">Rt Follicle Readings</th>
                        <th className="px-3 py-2.5">Lt Count</th>
                        <th className="px-3 py-2.5">Rt Count</th>
                        <th className="px-3 py-2.5">Remark</th>
                        <th className="px-3 py-2.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {record.follicularRows.map((row, idx) => (
                        <tr key={`${row.iuifsId}-${idx}`} className="transition hover:bg-indigo-50/35">
                          <td className="px-3 py-2.5 whitespace-nowrap font-semibold text-slate-800">
                            {formatDateLabel(row.date)}
                          </td>
                          <td className="px-3 py-2.5">
                            <span className="rounded-md bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">
                              Day {row.day}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 font-medium text-slate-700">{row.endoThickness}</td>
                          <td className="px-3 py-2.5 text-slate-600">{row.cxMucus || '—'}</td>
                          <td className="px-3 py-2.5 font-mono text-[11px] text-slate-700">{row.ltRd || '—'}</td>
                          <td className="px-3 py-2.5 font-mono text-[11px] text-slate-700">{row.rtRd || '—'}</td>
                          <td className="px-3 py-2.5 font-semibold text-slate-700">{row.ltOvaryFollicle}</td>
                          <td className="px-3 py-2.5 font-semibold text-slate-700">{row.rtOvaryFollicle}</td>
                          <td className="max-w-xs px-3 py-2.5 text-slate-600">{row.remark || '—'}</td>
                          <td className="px-3 py-2.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingFollicleIdx(idx);
                                  setFollicleModalOpen(true);
                                }}
                                className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleFollicleDelete(idx)}
                                className="rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50"
                              >
                                Delete
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                      {record.follicularRows.length === 0 && (
                        <tr>
                          <td colSpan={10} className="px-4 py-10 text-center text-slate-400">
                            No follicular study entries yet. Click <strong>+ Add Scan Entry</strong> to record a scan.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </SectionCard>

              <SectionCard title="Cycle Termination Status" accent="teal">
                <div className="space-y-3">
                  <label className={pillCls(record.follicularMeta.terminated, 'rose')}>
                    <input
                      type="checkbox"
                      checked={record.follicularMeta.terminated}
                      onChange={(e) =>
                        setRecord((r) =>
                          r
                            ? {
                                ...r,
                                follicularMeta: { ...r.follicularMeta, terminated: e.target.checked },
                              }
                            : r
                        )
                      }
                      className="h-3.5 w-3.5 accent-rose-600"
                    />
                    Mark Cycle as Terminated
                  </label>

                  <div className="grid gap-3 md:grid-cols-3">
                    <label className={labelCls}>
                      Termination Reason
                      <select
                        value={record.follicularMeta.termId}
                        onChange={(e) =>
                          setRecord((r) =>
                            r
                              ? {
                                  ...r,
                                  follicularMeta: {
                                    ...r.follicularMeta,
                                    termId: Number(e.target.value) || 0,
                                  },
                                }
                              : r
                          )
                        }
                        className={inputCls}
                      >
                        <option value={0}>Select reason…</option>
                        {lookups.termination.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className={`${labelCls} md:col-span-2`}>
                      Termination Note
                      <input
                        value={record.follicularMeta.note}
                        onChange={(e) =>
                          setRecord((r) =>
                            r
                              ? {
                                  ...r,
                                  follicularMeta: { ...r.follicularMeta, note: e.target.value },
                                }
                              : r
                          )
                        }
                        placeholder="Clinical notes if cycle terminated…"
                        className={inputCls}
                      />
                    </label>
                  </div>
                </div>
              </SectionCard>
            </div>
          )}

          {/* TAB 3: ANALYSIS */}
          {activeTab === 'analysis' && (
            <div className="space-y-3">
              <SectionCard title="Semen Analysis Mode" accent="indigo">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap gap-2">
                    {[
                      { val: 'SQA', label: 'SQA' },
                      { val: 'HSA', label: 'HSA' },
                      { val: '0', label: 'Single I.U.I' },
                      { val: '1', label: 'Double I.U.I' },
                    ].map((opt) => {
                      const active = flow.analysisNeeded && record.summaryMode === opt.val;
                      const disabled = flow.lockAnalysis || !isNew;
                      return (
                        <label
                          key={opt.val}
                          className={`${pillCls(active, 'indigo')} ${disabled ? 'opacity-65 cursor-not-allowed' : ''}`}
                        >
                          <input
                            type="radio"
                            name="summaryMode"
                            disabled={disabled}
                            checked={active}
                            onChange={() =>
                              setRecord((r) => {
                                if (!r) return r;
                                const nextType = opt.val === 'SQA' ? 0 : opt.val === 'HSA' ? 1 : 2;
                                return {
                                  ...r,
                                  summaryMode: opt.val as IuiFullRecord['summaryMode'],
                                  analysis1: { ...r.analysis1, type: nextType },
                                  analysis2: { ...r.analysis2, type: nextType },
                                };
                              })
                            }
                            className="h-3.5 w-3.5 accent-indigo-600"
                          />
                          {opt.label}
                        </label>
                      );
                    })}
                  </div>

                  {!flow.analysisNeeded && (
                    <span className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800">
                      FM / TIC Selected — Semen Analysis Not Required
                    </span>
                  )}
                </div>
              </SectionCard>

              <div className={`grid gap-3 ${showDoubleAnalysis ? 'lg:grid-cols-2' : 'max-w-3xl'}`}>
                <AnalysisSummaryCard
                  title={card1Title}
                  pairName={
                    record.summaryMode === 'HSA' || record.summaryMode === 'SQA'
                      ? husbDisplayName
                      : patDisplayName
                  }
                  analysis={record.analysis1}
                  lookups={lookups}
                  disabled={!flow.analysisNeeded}
                  onOpenModal={() => setAnalysisModalIdx(1)}
                />

                {showDoubleAnalysis && (
                  <AnalysisSummaryCard
                    title="IUI-B (2nd)"
                    pairName={patDisplayName}
                    analysis={record.analysis2}
                    lookups={lookups}
                    disabled={!flow.analysisNeeded}
                    onOpenModal={() => setAnalysisModalIdx(2)}
                  />
                )}
              </div>
            </div>
          )}

          {/* TAB 4: PROCEDURE DETAILS */}
          {activeTab === 'procedure' && (
            <SectionCard title="Insemination Procedure Details" accent="violet" className="mx-auto max-w-4xl">
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-4 rounded-xl border border-slate-100 bg-slate-50/70 p-3">
                  <label className={pillCls(pd.bleeding, 'rose')}>
                    <input
                      type="checkbox"
                      checked={pd.bleeding}
                      onChange={(e) => patchPd({ bleeding: e.target.checked })}
                      className="h-3.5 w-3.5 accent-rose-600"
                    />
                    Bleeding Observed
                  </label>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                      Procedure Ease:
                    </span>
                    {[
                      { val: 0, label: 'Easy', tone: 'emerald' as const },
                      { val: 1, label: 'Difficult', tone: 'rose' as const },
                    ].map((opt) => (
                      <label key={opt.val} className={pillCls(pd.procedure === opt.val, opt.tone)}>
                        <input
                          type="radio"
                          name="procDiff"
                          checked={pd.procedure === opt.val}
                          onChange={() => patchPd({ procedure: opt.val })}
                          className="h-3.5 w-3.5 accent-indigo-600"
                        />
                        {opt.label}
                      </label>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <label className={labelCls}>
                    Catheter
                    <select
                      value={pd.cathId}
                      onChange={(e) => patchPd({ cathId: Number(e.target.value) || 0 })}
                      className={inputCls}
                    >
                      <option value={0}>Select catheter…</option>
                      {lookups.catheter.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className={labelCls}>
                    Finding
                    <select
                      value={pd.finding}
                      onChange={(e) => patchPd({ finding: e.target.value })}
                      className={inputCls}
                    >
                      <option value="0">Select finding…</option>
                      {lookups.finding.map((f) => (
                        <option key={f.id} value={String(f.id)}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className={labelCls}>
                    Done By
                    <select
                      value={pd.doneId}
                      onChange={(e) => patchPd({ doneId: Number(e.target.value) || 0 })}
                      className={inputCls}
                    >
                      <option value={0}>Select doctor…</option>
                      {lookups.doneBy.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <label className={labelCls}>
                  Procedure Remark
                  <textarea
                    rows={3}
                    value={pd.remark}
                    onChange={(e) => patchPd({ remark: e.target.value })}
                    placeholder="Notes about catheter passage, cervical position, or patient comfort…"
                    className={textareaCls}
                  />
                </label>
              </div>
            </SectionCard>
          )}

          {/* TAB 5: OUTCOME */}
          {activeTab === 'outcome' && (
            <SectionCard title="Outcome & Post-IUI Treatment" accent="emerald">
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <label className={labelCls}>
                    B-HCG Date
                    <input
                      type="date"
                      value={oc.bhcgDate}
                      onChange={(e) => patchOc({ bhcgDate: e.target.value })}
                      className={inputCls}
                    />
                  </label>
                  <label className={labelCls}>
                    B-HCG Value
                    <input
                      type="number"
                      value={oc.value}
                      onChange={(e) => patchOc({ value: Number(e.target.value) || 0 })}
                      className={inputCls}
                    />
                  </label>
                  <label className={labelCls}>
                    No. of Sac
                    <input
                      type="number"
                      value={oc.noOfSac}
                      onChange={(e) => patchOc({ noOfSac: Number(e.target.value) || 0 })}
                      className={inputCls}
                    />
                  </label>
                  <label className={labelCls}>
                    Post IUI Day
                    <input
                      type="number"
                      value={oc.postIuiDay}
                      onChange={(e) => patchOc({ postIuiDay: Number(e.target.value) || 0 })}
                      className={inputCls}
                    />
                  </label>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="mr-1 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                      Outcome:
                    </span>
                    {[
                      { val: 0, label: 'Pregnant', tone: 'emerald' as const },
                      { val: 1, label: 'Not Pregnant', tone: 'rose' as const },
                      { val: 2, label: 'Not Known', tone: 'indigo' as const },
                    ].map((opt) => (
                      <label key={opt.val} className={pillCls(oc.outcome === opt.val, opt.tone)}>
                        <input
                          type="radio"
                          name="iuiOutcome"
                          checked={oc.outcome === opt.val}
                          onChange={() =>
                            patchOc({
                              outcome: opt.val,
                              pregOpt: 0,
                              pregDelOpt: 0,
                            })
                          }
                          className="h-3.5 w-3.5 accent-indigo-600"
                        />
                        {opt.label}
                      </label>
                    ))}
                  </div>

                  {oc.outcome === 0 && (
                    <div className="flex flex-wrap items-center gap-2 border-t border-slate-200/80 pt-2.5">
                      <span className="mr-1 text-[11px] font-semibold text-emerald-800">
                        Pregnancy Status:
                      </span>
                      {[
                        { val: 0, label: 'Aborted' },
                        { val: 1, label: 'Ectopic' },
                        { val: 2, label: 'On Going' },
                        { val: 3, label: 'Delivered' },
                      ].map((opt) => (
                        <label key={opt.val} className={pillCls(oc.pregOpt === opt.val, 'emerald')}>
                          <input
                            type="radio"
                            name="iuiPregOpt"
                            checked={oc.pregOpt === opt.val}
                            onChange={() => patchOc({ pregOpt: opt.val })}
                            className="h-3.5 w-3.5 accent-emerald-600"
                          />
                          {opt.label}
                        </label>
                      ))}

                      {oc.pregOpt === 3 && (
                        <select
                          value={oc.pregDelOpt}
                          onChange={(e) => patchOc({ pregDelOpt: Number(e.target.value) || 0 })}
                          className="h-8 rounded-lg border border-emerald-300 bg-white px-2.5 text-xs font-semibold text-slate-800 focus:border-emerald-500 focus:outline-none"
                        >
                          <option value={0}>Singleton</option>
                          <option value={2}>Twin</option>
                          <option value={3}>Triplet</option>
                          <option value={4}>Quadruplets</option>
                        </select>
                      )}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                  <div>
                    <div className="flex items-center justify-between">
                      <span className={labelCls}>Post IUI Treatment</span>
                      <button
                        type="button"
                        onClick={() => setPrescriptionOpen(true)}
                        className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-bold text-white shadow-2xs transition hover:bg-indigo-700"
                      >
                        + Add Prescription
                      </button>
                    </div>
                    <textarea
                      rows={4}
                      value={oc.postTreat}
                      onChange={(e) => patchOc({ postTreat: e.target.value })}
                      placeholder="Prescribed luteal support / medications…"
                      className={textareaCls}
                    />
                  </div>

                  <label className={labelCls}>
                    Patient Advice
                    <textarea
                      rows={4}
                      value={oc.advice}
                      onChange={(e) => patchOc({ advice: e.target.value })}
                      placeholder="Follow-up instructions & B-HCG date reminder…"
                      className={textareaCls}
                    />
                  </label>
                </div>
              </div>
            </SectionCard>
          )}

          {/* Action Footer */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 shadow-2xs">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={activeTabIndex <= 0}
                onClick={() => setActiveTab(TABS[activeTabIndex - 1].key)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
              >
                ← Prev
              </button>
              <button
                type="button"
                disabled={activeTabIndex >= TABS.length - 1}
                onClick={() => setActiveTab(TABS[activeTabIndex + 1].key)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Next →
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => router.push('/iui?status=cancelled')}
                className="rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50"
              >
                Cancel
              </button>
              {isDeleteMode ? (
                <button
                  type="submit"
                  disabled={saving || record.isLock}
                  className="rounded-lg bg-rose-600 px-4 py-1.5 text-xs font-bold text-white shadow-2xs transition hover:bg-rose-700 disabled:opacity-50"
                >
                  {saving ? 'Deleting…' : 'Delete IUI'}
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={saving || record.isLock}
                  className="rounded-lg bg-gradient-to-r from-indigo-600 to-ferti-purple px-5 py-1.5 text-xs font-bold text-white shadow-2xs transition hover:opacity-95 disabled:opacity-50"
                >
                  {saving ? 'Saving…' : isNew ? 'Submit Cycle' : 'Update Cycle'}
                </button>
              )}
            </div>
          </div>
        </form>

        {/* Modals */}
        <IuiFollicleModal
          isOpen={follicleModalOpen}
          editingRow={editingFollicleIdx !== null ? record.follicularRows[editingFollicleIdx] ?? null : null}
          onClose={() => {
            setFollicleModalOpen(false);
            setEditingFollicleIdx(null);
          }}
          onSubmit={(row) => {
            setRecord((r) => {
              if (!r) return r;
              const rows = [...r.follicularRows];
              if (editingFollicleIdx !== null && rows[editingFollicleIdx]) {
                rows[editingFollicleIdx] = row;
              } else {
                rows.push(row);
              }
              return { ...r, follicularRows: rows };
            });
            setFollicleModalOpen(false);
            setEditingFollicleIdx(null);
          }}
        />

        <IuiAnalysisModal
          isOpen={analysisModalIdx !== null}
          isSecond={analysisModalIdx === 2}
          token={token}
          patId={patId}
          satId={satId}
          iuiId={record.iuiId}
          iuiIdOff={record.iuiIdOff}
          iuiDate={record.iuiDate}
          patName={record.patName || patientName}
          patHusbName={record.patHusbName || selectedPatient?.partner || ''}
          isLock={record.isLock}
          uterusIndicationText={uterusIndicationText}
          otherFreezingId={
            analysisModalIdx === 2 ? record.analysis1.freezingId : record.analysis2.freezingId
          }
          otherSpermName={
            analysisModalIdx === 2 ? record.analysis1.spermName : record.analysis2.spermName
          }
          otherSemenType={
            analysisModalIdx === 2 ? record.analysis1.semenType : record.analysis2.semenType
          }
          value={
            analysisModalIdx === 2
              ? record.analysis2
              : record.analysis1 || createEmptyAnalysis(today())
          }
          lookups={lookups}
          hsaSources={record.hsaSources}
          onClose={() => setAnalysisModalIdx(null)}
          onApply={(updated, savedMsg) => {
            setRecord((r) => {
              if (!r) return r;
              return analysisModalIdx === 2
                ? { ...r, analysis2: updated }
                : { ...r, analysis1: updated };
            });
            if (savedMsg) setSuccess(savedMsg);
            setAnalysisModalIdx(null);
          }}
        />

        <IuiPrescriptionModal
          isOpen={prescriptionOpen}
          token={token}
          onClose={() => setPrescriptionOpen(false)}
          onSelect={(line) => {
            patchOc({
              postTreat: oc.postTreat ? `${oc.postTreat}\n${line}` : line,
            });
          }}
        />
      </div>
    </PatientRequired>
  );
}
