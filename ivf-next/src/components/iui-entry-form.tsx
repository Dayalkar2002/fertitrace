'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { ModuleAlerts, ModuleCard, PatientRequired, usePatientIds } from '@/components/clinical/clinical-shared';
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
  IuiFollicularStudyRow,
  IuiFullRecord,
  IuiLookupItem,
  IuiLookups,
} from '@/lib/types/iui';

type IuiTabKey = 'uterus' | 'follicular' | 'analysis' | 'procedure' | 'outcome';

const TABS: Array<{ key: IuiTabKey; label: string }> = [
  { key: 'uterus', label: 'Uterus & Ovaries' },
  { key: 'follicular', label: 'Follicular Study' },
  { key: 'analysis', label: 'Analysis' },
  { key: 'procedure', label: 'Procedure Details' },
  { key: 'outcome', label: 'Outcome' },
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
const inputCls = 'mt-0.5 h-8 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-800 disabled:bg-slate-100';
const labelCls = 'block text-[11px] font-semibold text-slate-600';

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

  const rows: Array<[string, string]> = [
    ['Date', formatDateLabel(analysis.date)],
    ['Name', pairName],
    ['Abstinence', `${analysis.abstinence || 0} Days`],
    ['Sperm ID', lookupName(lookups.spermId, analysis.spermId, analysis.spermName)],
    ['Lab Operator', lookupName(lookups.labOperator, analysis.labOptId, analysis.labOptName)],
    ['Collection Problem', lookupName(lookups.collProb, analysis.collProbId, analysis.collProbName)],
    ['Method', lookupName(lookups.method, analysis.mtdId, analysis.mtdName)],
    ['Contamination', lookupName(lookups.contamination, analysis.contaminationId, analysis.contaminationName)],
    ['Normomorphs', `${analysis.normomorphs1 || 0}%`],
    ['Agglutination', analysis.agglutination || '—'],
    ['Antibodies', analysis.antibodies || '—'],
    ['Velocity', `${analysis.velocity || 0} r/Sec`],
    ['Linearity', lookupName(lookups.linearity, analysis.linId, analysis.linName)],
    ['Total Sperms', `${analysis.bSperms || 0} M/ml`],
    ['Total Motility', `${analysis.bMotility || 0}%`],
    ['Prog. Motility', `${analysis.bProgMotility || 0}%`],
    ['Round Cell', String(analysis.bRCell || 0)],
  ];

  return (
    <div className="overflow-hidden rounded-xl border border-amber-300 bg-white shadow-2xs">
      <div className="flex items-center justify-between bg-[#a66c18] px-4 py-2 text-white">
        <span className="text-xs font-bold uppercase tracking-wide">{title}</span>
        {analysis.freezingId && (
          <span className="rounded bg-white/20 px-2 py-0.5 font-mono text-[10px] font-bold">
            Vial: {analysis.freezingId}
          </span>
        )}
      </div>
      <div className="divide-y divide-slate-100 text-xs">
        {rows.map(([k, v]) => (
          <div key={k} className="grid grid-cols-[140px_1fr] px-4 py-1.5">
            <span className="font-semibold text-slate-500">{k} :</span>
            <span className="font-medium text-slate-800">{v}</span>
          </div>
        ))}
      </div>
      <div className="flex justify-end border-t border-slate-100 bg-slate-50 px-4 py-2.5">
        <button
          type="button"
          disabled={disabled}
          onClick={onOpenModal}
          className="rounded-lg bg-[#123E73] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#0d2e56] disabled:cursor-not-allowed disabled:opacity-50"
        >
          Analysis…
        </button>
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
    if (isDeleteMode && !confirm(`Delete IUI record ${record.iuiId}? This will remove all tabs and release any thawed vials.`)) {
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
        <ModuleCard title="Intrauterine Insemination (IUI) Entry Module">
          <p className="text-sm text-slate-500">Loading IUI module…</p>
        </ModuleCard>
      </PatientRequired>
    );
  }

  if (!record) {
    return (
      <PatientRequired>
        <ModuleCard title="Intrauterine Insemination (IUI) Entry Module">
          <ModuleAlerts error={error || 'Unable to load IUI record.'} />
          <Link href="/iui" className="text-sm text-brand-primary hover:underline">
            ← Back to IUI List
          </Link>
        </ModuleCard>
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

  return (
    <PatientRequired>
      <ModuleCard title="Intrauterine Insemination (IUI) Entry Module">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <Link href="/iui" className="text-xs font-semibold text-brand-primary hover:underline">
            ← Back to IUI List
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            {!isNew && record.iuiId && (
              <Link
                href={`/reports/andrology/iui`}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                View IUI Summary Report
              </Link>
            )}
            {record.isLock && (
              <button
                type="button"
                onClick={() => void handleUnlock()}
                className="rounded-lg bg-amber-600 px-2.5 py-1 text-xs font-bold text-white hover:bg-amber-700"
              >
                Unlock Cycle
              </button>
            )}
          </div>
        </div>

        <ModuleAlerts error={error} success={success} />

        {record.isLock && (
          <div className="mb-2.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900">
            This IUI cycle is currently locked. Click &ldquo;Unlock Cycle&rdquo; to make edits.
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-2.5">
          {/* Top Header Bar: Tabs + Cycle No + Date */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
            <div className="flex flex-wrap gap-1">
              {TABS.map((tab) => {
                const active = activeTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setActiveTab(tab.key)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                      active
                        ? 'bg-[#68a91b] text-white shadow-xs'
                        : 'bg-[#d0e4a6]/60 text-slate-800 hover:bg-[#d0e4a6]'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              {record.iuiId && (
                <div className="rounded-md bg-white px-2 py-1 font-mono font-bold text-[#123E73] border border-slate-200">
                  ID: {record.iuiId}
                </div>
              )}
              <label className="flex items-center gap-1 font-semibold text-slate-700">
                Cycle No :
                <input
                  value={record.iuiIdOff}
                  onChange={(e) => setRecord((r) => (r ? { ...r, iuiIdOff: e.target.value } : r))}
                  className="h-7 w-16 rounded border border-slate-300 bg-white px-2 text-xs"
                />
              </label>
              <label className="flex items-center gap-1 font-semibold text-slate-700">
                Date :
                <input
                  type="date"
                  value={record.iuiDate}
                  onChange={(e) => setRecord((r) => (r ? { ...r, iuiDate: e.target.value } : r))}
                  className="h-7 rounded border border-slate-300 bg-white px-2 text-xs"
                />
              </label>
            </div>
          </div>

          {/* TAB 1: UTERUS & OVARIES (Compact 2-Column Single Screen) */}
          {activeTab === 'uterus' && (
            <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
              {/* Uterus */}
              <section className="overflow-hidden rounded-xl border border-amber-300 bg-white">
                <div className="bg-[#a66c18] px-3 py-1 text-[11px] font-bold uppercase text-white">
                  Uterus
                </div>
                <div className="grid gap-2 p-2.5 sm:grid-cols-2">
                  <div>
                    <span className={labelCls}>Uterus</span>
                    <div className="mt-1 flex flex-wrap gap-2 text-[11px] text-slate-700">
                      {[
                        { key: 'uterusNotSeen', label: 'Not Seen' },
                        { key: 'uterusNormal', label: 'Normal' },
                        { key: 'uterusEnlargedAvaf', label: 'Enlarged & AVAF' },
                        { key: 'uterusRf', label: 'RF' },
                        { key: 'uterusRv', label: 'RV' },
                      ].map((item) => (
                        <label key={item.key} className="flex items-center gap-1">
                          <input
                            type="checkbox"
                            checked={Boolean(uo[item.key as keyof typeof uo])}
                            onChange={(e) => patchUo({ [item.key]: e.target.checked })}
                          />
                          {item.label}
                        </label>
                      ))}
                    </div>
                  </div>

                  <label className={labelCls}>
                    Uterine Measurement L x B x T (Cms)
                    <input
                      value={uo.uterineMeasurement}
                      onChange={(e) => patchUo({ uterineMeasurement: e.target.value })}
                      className={inputCls}
                    />
                  </label>

                  <div>
                    <span className={labelCls}>EchoPattern</span>
                    <div className="mt-1 flex flex-wrap gap-3 text-[11px] text-slate-700">
                      <label className="flex items-center gap-1">
                        <input
                          type="checkbox"
                          checked={uo.echoHomogeneous}
                          onChange={(e) => patchUo({ echoHomogeneous: e.target.checked })}
                        />
                        HOMOGENEOUS
                      </label>
                      <label className="flex items-center gap-1">
                        <input
                          type="checkbox"
                          checked={uo.echoHeterogeneous}
                          onChange={(e) => patchUo({ echoHeterogeneous: e.target.checked })}
                        />
                        HETROGENEOUS
                      </label>
                    </div>
                  </div>

                  <label className={labelCls}>
                    Focal Lesion
                    <input
                      value={uo.focalLesion}
                      onChange={(e) => patchUo({ focalLesion: e.target.value })}
                      className={inputCls}
                    />
                  </label>

                  <label className={labelCls}>
                    Endometrial echo
                    <input
                      value={uo.endometrialEcho}
                      onChange={(e) => patchUo({ endometrialEcho: e.target.value })}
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
                      <option value={0}>Select</option>
                      {lookups.indication.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </section>

              {/* Ovaries + Type Of Stimulation */}
              <div className="space-y-2.5">
                <section className="overflow-hidden rounded-xl border border-amber-300 bg-white">
                  <div className="bg-[#a66c18] px-3 py-1 text-[11px] font-bold uppercase text-white">
                    Ovaries
                  </div>
                  <div className="grid gap-2 p-2.5 grid-cols-3">
                    <label className={labelCls}>
                      Size (Rt) Cms
                      <input
                        type="number"
                        step="0.1"
                        value={uo.ovarySizeRt}
                        onChange={(e) => patchUo({ ovarySizeRt: Number(e.target.value) || 0 })}
                        className={inputCls}
                      />
                    </label>
                    <label className={labelCls}>
                      Size (Lt) Cms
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
                        className={inputCls}
                      />
                    </label>
                  </div>
                </section>

                <section className="overflow-hidden rounded-xl border border-amber-300 bg-white">
                  <div className="bg-[#a66c18] px-3 py-1 text-[11px] font-bold uppercase text-white">
                    Type Of Stimulation
                  </div>
                  <div className="grid gap-2 p-2.5 sm:grid-cols-3">
                    <div className="sm:col-span-2">
                      <span className={labelCls}>Type</span>
                      <div className="mt-1 flex flex-wrap gap-2 text-[11px] text-slate-700">
                        {STIMULATION_TYPES.map((st) => (
                          <label key={st.value} className="flex items-center gap-1">
                            <input
                              type="radio"
                              name="iuiStimType"
                              checked={uo.stimulationType === st.value}
                              onChange={() => patchUo({ stimulationType: st.value })}
                            />
                            {st.label}
                          </label>
                        ))}
                      </div>
                    </div>
                    <label className={labelCls}>
                      L.M.P.
                      <input
                        type="date"
                        value={uo.lmp}
                        onChange={(e) => patchUo({ lmp: e.target.value })}
                        className={inputCls}
                      />
                    </label>
                    <label className={`${labelCls} sm:col-span-2`}>
                      Remarks
                      <input
                        value={uo.stimRemarks}
                        onChange={(e) => patchUo({ stimRemarks: e.target.value })}
                        className={inputCls}
                      />
                    </label>
                    <label className={labelCls}>
                      No of Days
                      <input
                        type="number"
                        step="0.5"
                        value={uo.noOfDays}
                        onChange={(e) => patchUo({ noOfDays: Number(e.target.value) || 0 })}
                        className={inputCls}
                      />
                    </label>
                    <label className={`${labelCls} sm:col-span-3`}>
                      Medication
                      <input
                        value={uo.medication}
                        onChange={(e) => patchUo({ medication: e.target.value })}
                        className={inputCls}
                      />
                    </label>
                  </div>
                </section>
              </div>

              {/* Findings (Full Width Compact Strip) */}
              <section className="overflow-hidden rounded-xl border border-amber-300 bg-white lg:col-span-2">
                <div className="bg-[#a66c18] px-3 py-1 text-[11px] font-bold uppercase text-white">
                  Findings
                </div>
                <div className="space-y-2 p-2.5">
                  <div className="flex flex-wrap gap-3 text-xs text-slate-700">
                    {FINDINGS_CHECKBOXES.map((f) => (
                      <label key={f.key} className="flex items-center gap-1.5 font-medium">
                        <input
                          type="checkbox"
                          checked={Boolean(uo[f.key])}
                          onChange={(e) => handleFindingCheckbox(f.key, e.target.checked)}
                        />
                        {f.label}
                      </label>
                    ))}
                  </div>

                  {uo.findingMaleSubfertility && (
                    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-200 bg-amber-50/60 px-2.5 py-1.5 text-xs text-slate-700">
                      <span className="font-bold text-amber-900">Male Subfertility:</span>
                      {MALE_SUBFERTILITY_OPTIONS.map((opt) => (
                        <label key={opt.value} className="flex items-center gap-1">
                          <input
                            type="radio"
                            name="maleSubOpt"
                            checked={uo.maleSubfertilityOpt === opt.value}
                            onChange={() => patchUo({ maleSubfertilityOpt: opt.value })}
                          />
                          {opt.label}
                        </label>
                      ))}
                    </div>
                  )}

                  <div className="grid gap-2.5 md:grid-cols-2">
                    <label className={labelCls}>
                      Associated Findings
                      <textarea
                        rows={2}
                        value={uo.associatedFindings}
                        onChange={(e) => patchUo({ associatedFindings: e.target.value })}
                        className="mt-0.5 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-800"
                      />
                    </label>
                    <label className={labelCls}>
                      Indications
                      <textarea
                        rows={2}
                        value={uo.findingsIndications}
                        onChange={(e) => patchUo({ findingsIndications: e.target.value })}
                        className="mt-0.5 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-800"
                      />
                    </label>
                  </div>
                </div>
              </section>
            </div>
          )}

          {/* TAB 2: FOLLICULAR STUDY */}
          {activeTab === 'follicular' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold uppercase tracking-wide text-slate-700">
                  Follicular Study Monitoring
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setEditingFollicleIdx(null);
                    setFollicleModalOpen(true);
                  }}
                  className="rounded-lg bg-brand-primary px-4 py-2 text-xs font-bold text-white hover:bg-brand-dark"
                >
                  + Add New
                </button>
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="min-w-full text-xs">
                  <thead className="bg-slate-50 text-left uppercase text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Select</th>
                      <th className="px-3 py-2">Date</th>
                      <th className="px-3 py-2">Day</th>
                      <th className="px-3 py-2">Endo Thickness</th>
                      <th className="px-3 py-2">CX Mucus</th>
                      <th className="px-3 py-2">Rd (Lt)</th>
                      <th className="px-3 py-2">Rd (Rt)</th>
                      <th className="px-3 py-2">Ovary Follicle (Lt)</th>
                      <th className="px-3 py-2">Ovary Follicle (Rt)</th>
                      <th className="px-3 py-2">Remark</th>
                      <th className="px-3 py-2">Delete</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {record.follicularRows.map((row, idx) => (
                      <tr key={`${row.iuifsId}-${idx}`} className="hover:bg-slate-50/70">
                        <td className="px-3 py-2">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingFollicleIdx(idx);
                              setFollicleModalOpen(true);
                            }}
                            className="font-semibold text-brand-primary hover:underline"
                          >
                            Select
                          </button>
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">{formatDateLabel(row.date)}</td>
                        <td className="px-3 py-2">{row.day}</td>
                        <td className="px-3 py-2">{row.endoThickness}</td>
                        <td className="px-3 py-2">{row.cxMucus || '—'}</td>
                        <td className="px-3 py-2">{row.ltRd || '—'}</td>
                        <td className="px-3 py-2">{row.rtRd || '—'}</td>
                        <td className="px-3 py-2">{row.ltOvaryFollicle}</td>
                        <td className="px-3 py-2">{row.rtOvaryFollicle}</td>
                        <td className="px-3 py-2 max-w-xs">{row.remark || '—'}</td>
                        <td className="px-3 py-2">
                          <button
                            type="button"
                            onClick={() => void handleFollicleDelete(idx)}
                            className="font-semibold text-red-600 hover:underline"
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))}
                    {record.follicularRows.length === 0 && (
                      <tr>
                        <td colSpan={11} className="px-3 py-6 text-center text-slate-400">
                          No follicular study entries yet. Click &ldquo;+ Add New&rdquo; to add one.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                <label className="flex items-center gap-2 text-xs font-bold text-slate-700">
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
                  />
                  Terminated
                </label>
                <div className="grid gap-3 md:grid-cols-3">
                  <label className={labelCls}>
                    Reason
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
                      <option value={0}>Select</option>
                      {lookups.termination.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className={`${labelCls} md:col-span-2`}>
                    Note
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
                      className={inputCls}
                    />
                  </label>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: ANALYSIS */}
          {activeTab === 'analysis' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5">
                <div className="flex flex-wrap items-center gap-4 text-xs font-semibold text-slate-700">
                  {[
                    { val: 'SQA', label: 'SQA' },
                    { val: 'HSA', label: 'HSA' },
                    { val: '0', label: 'Single I.U.I' },
                    { val: '1', label: 'Double I.U.I' },
                  ].map((opt) => (
                    <label key={opt.val} className="flex items-center gap-1.5">
                      <input
                        type="radio"
                        name="summaryMode"
                        disabled={flow.lockAnalysis || !isNew}
                        checked={flow.analysisNeeded && record.summaryMode === opt.val}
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
                      />
                      {opt.label}
                    </label>
                  ))}
                </div>
                {!flow.analysisNeeded && (
                  <span className="rounded bg-amber-100 px-2.5 py-1 text-[11px] font-bold text-amber-800">
                    FM / TIC Selected — Semen Analysis Not Required
                  </span>
                )}
              </div>

              <div className={`grid gap-4 ${showDoubleAnalysis ? 'lg:grid-cols-2' : 'max-w-2xl'}`}>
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

          {/* TAB 4: PROCEDURE DETAILS (Compact) */}
          {activeTab === 'procedure' && (
            <section className="mx-auto max-w-4xl rounded-xl border border-amber-300 bg-white overflow-hidden">
              <div className="bg-[#a66c18] px-3 py-1 text-[11px] font-bold uppercase text-white">
                Procedure Details
              </div>
              <div className="grid grid-cols-1 gap-2.5 p-3 sm:grid-cols-3">
                <div className="flex items-center gap-5 sm:col-span-3">
                  <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                    <input
                      type="checkbox"
                      checked={pd.bleeding}
                      onChange={(e) => patchPd({ bleeding: e.target.checked })}
                    />
                    Bleeding
                  </label>
                  <div className="flex items-center gap-3 text-xs text-slate-700">
                    <span className="font-semibold text-slate-600">Procedure:</span>
                    {[
                      { val: 0, label: 'Easy' },
                      { val: 1, label: 'Difficult' },
                    ].map((opt) => (
                      <label key={opt.val} className="flex items-center gap-1">
                        <input
                          type="radio"
                          name="procDiff"
                          checked={pd.procedure === opt.val}
                          onChange={() => patchPd({ procedure: opt.val })}
                        />
                        {opt.label}
                      </label>
                    ))}
                  </div>
                </div>

                <label className={labelCls}>
                  Catheter
                  <select
                    value={pd.cathId}
                    onChange={(e) => patchPd({ cathId: Number(e.target.value) || 0 })}
                    className={inputCls}
                  >
                    <option value={0}>Select</option>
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
                    <option value="0">Select</option>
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
                    <option value={0}>Select</option>
                    {lookups.doneBy.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className={`${labelCls} sm:col-span-3`}>
                  Remark
                  <textarea
                    rows={2}
                    value={pd.remark}
                    onChange={(e) => patchPd({ remark: e.target.value })}
                    className="mt-0.5 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-800"
                  />
                </label>
              </div>
            </section>
          )}

          {/* TAB 5: OUTCOME (Compact Side-by-Side) */}
          {activeTab === 'outcome' && (
            <section className="rounded-xl border border-amber-300 bg-white overflow-hidden">
              <div className="bg-[#a66c18] px-3 py-1 text-[11px] font-bold uppercase text-white">
                Outcome &amp; Post IUI Treatment
              </div>
              <div className="space-y-2.5 p-3">
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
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
                    Value
                    <input
                      type="number"
                      value={oc.value}
                      onChange={(e) => patchOc({ value: Number(e.target.value) || 0 })}
                      className={inputCls}
                    />
                  </label>
                  <label className={labelCls}>
                    No. Of Sac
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

                <div className="flex flex-wrap items-center gap-4 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700">
                  <span className="font-bold text-slate-600">OutCome:</span>
                  {[
                    { val: 0, label: 'Pregnant' },
                    { val: 1, label: 'Not Pregnant' },
                    { val: 2, label: 'Not Known' },
                  ].map((opt) => (
                    <label key={opt.val} className="flex items-center gap-1">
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
                      />
                      {opt.label}
                    </label>
                  ))}

                  {oc.outcome === 0 && (
                    <div className="flex flex-wrap items-center gap-3 border-l border-slate-300 pl-3">
                      {[
                        { val: 0, label: 'Aborted' },
                        { val: 1, label: 'Ectopic' },
                        { val: 2, label: 'On Going' },
                        { val: 3, label: 'Delivered' },
                      ].map((opt) => (
                        <label key={opt.val} className="flex items-center gap-1">
                          <input
                            type="radio"
                            name="iuiPregOpt"
                            checked={oc.pregOpt === opt.val}
                            onChange={() => patchOc({ pregOpt: opt.val })}
                          />
                          {opt.label}
                        </label>
                      ))}

                      {oc.pregOpt === 3 && (
                        <select
                          value={oc.pregDelOpt}
                          onChange={(e) => patchOc({ pregDelOpt: Number(e.target.value) || 0 })}
                          className="h-7 rounded border border-slate-300 bg-white px-2 text-xs"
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

                <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
                  <div>
                    <div className="flex items-center justify-between">
                      <span className={labelCls}>Post IUI Treatment</span>
                      <button
                        type="button"
                        onClick={() => setPrescriptionOpen(true)}
                        className="rounded bg-[#123E73] px-2.5 py-0.5 text-[10px] font-bold text-white hover:bg-[#0d2e56]"
                      >
                        + Add Prescription
                      </button>
                    </div>
                    <textarea
                      rows={3}
                      value={oc.postTreat}
                      onChange={(e) => patchOc({ postTreat: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-800"
                    />
                  </div>

                  <label className={labelCls}>
                    Advice
                    <textarea
                      rows={3}
                      value={oc.advice}
                      onChange={(e) => patchOc({ advice: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-800"
                    />
                  </label>
                </div>
              </div>
            </section>
          )}

          {/* Action Footer */}
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 pt-2.5">
            <button
              type="button"
              onClick={() => router.push('/iui?status=cancelled')}
              className="rounded-lg border border-slate-300 bg-white px-5 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>
            {isDeleteMode ? (
              <button
                type="submit"
                disabled={saving || record.isLock}
                className="rounded-lg bg-red-600 px-6 py-2 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {saving ? 'Deleting…' : 'Delete IUI'}
              </button>
            ) : (
              <button
                type="submit"
                disabled={saving || record.isLock}
                className="rounded-lg bg-brand-primary px-6 py-2 text-sm font-bold text-white hover:bg-brand-dark disabled:opacity-50"
              >
                {saving ? 'Saving…' : isNew ? 'Submit' : 'Update'}
              </button>
            )}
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
      </ModuleCard>
    </PatientRequired>
  );
}
