'use client';

import { useEffect, useState } from 'react';
import { ModuleAlerts, PatientRequired, usePatientIds } from '@/components/clinical/clinical-shared';
import { SummaryWorkspace } from '@/components/reports/summary-workspace';
import { SmartArtSheet } from '@/components/reports/smart-cycle-sheet';
import { CraftPage, CraftPaper } from '@/components/reports/craft-report';
import { useAuth } from '@/contexts/auth-context';
import { ApiError } from '@/lib/api';
import { listArtCycles, loadArtCycleSummary, type ArtCycleOption, type ArtCycleSummaryResult } from '@/lib/services/reports';
import { ART_CYCLE_TYPES, ART_CYCLE_LABELS } from '@/lib/types/reports';
import type { ReportRow } from '@/lib/types/reports';

const ART_TYPE_DESCRIPTIONS: Record<string, string> = {
  'OP+ET': 'Oocyte Pick-up + Embryo Transfer',
  FET: 'Frozen Embryo Transfer',
  OF: 'Oocyte Cryopreservation',
  THO: 'Thaw Oocyte + Embryo Transfer',
  ER: 'Embryo Recipient',
  OD: 'Oocyte Donor',
  OR: 'Oocyte Recipient',
};

function sectionRows(summary: ArtCycleSummaryResult | null, name: string): ReportRow[] {
  return summary?.sections.find((s) => s.name === name)?.rows || [];
}

function artHeading(typeIndex?: number, title?: string): string {
  switch (typeIndex) {
    case 0:
      return 'ART CYCLE SUMMARY - OP+ET';
    case 1:
      return 'ART CYCLE SUMMARY - FET';
    case 2:
      return 'ART CYCLE SUMMARY - Frozen Oocyte Donor';
    case 3:
      return 'ART CYCLE SUMMARY - THO+ET';
    case 4:
      return 'ART CYCLE SUMMARY - ER+ET';
    case 5:
      return 'ART CYCLE SUMMARY - OD';
    case 6:
      return 'ART CYCLE SUMMARY - OR+ET';
  }
  if (title === 'FET Report') return 'Frozen Embryo Transfer (FET) Report';
  if (title === 'Embryos Report') return 'Embryo Recipient Report';
  if (title === 'Oocytes Report') return 'Oocyte Cryopreservation Report';
  return 'Assisted Reproductive Technology (ART) Cycle Report';
}

export function ArtCycleReport() {
  const { token } = useAuth();
  const { patId, satId, patientName, ready, selectedPatient } = usePatientIds();
  const [cycles, setCycles] = useState<ArtCycleOption[]>([]);
  const [selectedId, setSelectedId] = useState('0');
  const [loadingList, setLoadingList] = useState(false);
  const [loadingSummary, setLoadingSummary] = useState(false);
  const [error, setError] = useState('');
  const [summary, setSummary] = useState<ArtCycleSummaryResult | null>(null);
  const [overrideType, setOverrideType] = useState<number | undefined>(undefined);
  const [reportView, setReportView] = useState<'summary' | 'embryo' | 'oocyte'>('summary');

  useEffect(() => {
    if (!token || !ready) return;
    let cancelled = false;
    setLoadingList(true);
    setError('');
    setSelectedId('0');
    setSummary(null);
    setOverrideType(undefined);
    listArtCycles(token, patId, satId)
      .then((rows) => {
        if (cancelled) return;
        setCycles(rows);
        if (rows[0]) setSelectedId(rows[0].id);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof ApiError ? err.message : 'Failed to load ART cycles.');
      })
      .finally(() => {
        if (!cancelled) setLoadingList(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, ready, patId, satId]);

  useEffect(() => {
    if (!token || selectedId === '0') {
      setSummary(null);
      return;
    }
    let cancelled = false;
    setLoadingSummary(true);
    setError('');
    loadArtCycleSummary(token, selectedId, overrideType, patientName)
      .then((data) => {
        if (!cancelled) setSummary(data);
      })
      .catch((err) => {
        if (!cancelled) {
          setSummary(null);
          setError(err instanceof ApiError ? err.message : 'Failed to load ART Cycle summary.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingSummary(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, selectedId, overrideType, patientName]);

  function handleCycleChange(newCycleId: string) {
    setOverrideType(undefined);
    setReportView('summary');
    setSelectedId(newCycleId);
  }

  const patient =
    sectionRows(summary, 'Patient Summary')[0] ||
    sectionRows(summary, 'FET Summary')[0] ||
    sectionRows(summary, 'Embryo Summary')[0] ||
    sectionRows(summary, 'Oocyte Summary')[0];
  const oocyteSummary = sectionRows(summary, 'Oocyte Summary')[0];
  const etRows = sectionRows(summary, 'ET Transfer')
    .concat(sectionRows(summary, 'ET Celler'))
    .concat(sectionRows(summary, 'Patient Transfer'));
  const btRows = sectionRows(summary, 'BT Transfer').concat(sectionRows(summary, 'BT Celler'));
  const oocyteStraw = sectionRows(summary, 'Oocyte Straw');
  const oocyteGamete = sectionRows(summary, 'Oocyte Gamete');
  const oocyteLocations = sectionRows(summary, 'Oocyte Locations');
  const etFrozen = sectionRows(summary, 'ET Frozen');
  const btFrozen = sectionRows(summary, 'BT Frozen');
  const refrozenLocations = sectionRows(summary, 'Refrozen Locations');
  const erSemen = sectionRows(summary, 'ER Donor Semen');

  const isUnderPrep = Boolean(
    summary?.underPreparation || summary?.sections.some((s) => s.name === 'Under Preparation')
  );
  const activeTypeIndex = overrideType !== undefined ? overrideType : (summary?.type ?? 0);
  const embryoEnabled =
    summary?.hasEmbryoFreezing ??
    (activeTypeIndex !== 5 &&
      activeTypeIndex !== 2 &&
      (etFrozen.length > 0 || btFrozen.length > 0 || refrozenLocations.length > 0));
  const oocyteEnabled =
    summary?.hasOocyteFreezing ?? (oocyteStraw.length > 0 || oocyteLocations.length > 0);
  const view =
    reportView === 'embryo' && embryoEnabled ? 'embryo' : reportView === 'oocyte' && oocyteEnabled ? 'oocyte' : 'summary';
  const lockId = (summary?.cycleId || selectedId.split('--')[0] || '').trim();

  const sheetTitle =
    view === 'oocyte' && oocyteSummary
      ? String(oocyteSummary.FreezeCaption || '') === 'Received from Donor'
        ? 'ART CYCLE SUMMARY - Frozen Oocyte Donor'
        : 'ART CYCLE SUMMARY - Frozen Oocyte Self'
      : summary?.sheetTitle || artHeading(summary?.type, summary?.title);

  const sheetSubtitle =
    view === 'oocyte' && oocyteSummary
      ? String(oocyteSummary.FreezeCaption || '') === 'Received from Donor'
        ? 'Frozen Oocyte Donor'
        : 'Frozen Oocyte Self'
      : summary?.sheetSubtitle || ART_CYCLE_LABELS[ART_CYCLE_TYPES[summary?.type ?? 0]] || summary?.typeLabel;

  return (
    <PatientRequired>
      <SummaryWorkspace
        title="ART Cycle Summary"
        token={token}
        patId={patId}
        patName={patientName}
        lockId={lockId}
        selectLabel="Cycle"
        selectValue={selectedId}
        onSelect={handleCycleChange}
        options={cycles.map((opt) => ({
          id: opt.id,
          label: opt.label,
          badge: opt.cycleId || opt.id.split('--')[0],
          title: opt.category || opt.label,
          subtitle: opt.patientName || patientName,
          meta: opt.date,
        }))}
        selectDisabled={loadingList}
        ready={Boolean(summary) && !loadingSummary && !isUnderPrep}
        procedures={ART_CYCLE_TYPES.map((option) => ({
          key: option,
          label: ART_CYCLE_LABELS[option] ?? option,
          description: ART_TYPE_DESCRIPTIONS[option],
        }))}
        procedureIndex={activeTypeIndex}
        onProcedure={(index) => setOverrideType(index)}
        reportViews={[
          { id: 'summary', label: 'Summary', enabled: true },
          { id: 'embryo', label: 'Embryo Freezing', enabled: embryoEnabled },
          { id: 'oocyte', label: 'Oocyte Freezing', enabled: oocyteEnabled },
        ]}
        reportView={view}
        onReportView={(id) => setReportView(id as 'summary' | 'embryo' | 'oocyte')}
      >
      {overrideType !== undefined && (
        <div className="print:hidden mb-2 flex items-center gap-2 text-[11px]">
          <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 font-semibold text-amber-700">
            Manual template · {ART_TYPE_DESCRIPTIONS[ART_CYCLE_TYPES[activeTypeIndex]] || ''}
          </span>
          <button type="button" onClick={() => setOverrideType(undefined)} className="font-bold text-[#6345A6] hover:underline">
            Auto-detect
          </button>
        </div>
      )}

      <ModuleAlerts error={error} />

      {!loadingList && !error && cycles.length === 0 && (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center shadow-card print:hidden">
          <h3 className="text-base font-bold text-slate-900">No ART Cycles Found</h3>
          <p className="mt-1 text-sm text-slate-500">
            There are no ART cycles recorded for <span className="font-semibold text-slate-700">{patientName || 'this patient'}</span> yet.
          </p>
        </div>
      )}

      {loadingSummary && (
        <div className="print:hidden mx-auto max-w-[210mm] space-y-3 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="mx-auto h-7 w-72 animate-pulse rounded-lg bg-slate-200" />
          <div className="grid grid-cols-3 gap-3">
            <div className="h-20 animate-pulse rounded-xl bg-slate-100" />
            <div className="h-20 animate-pulse rounded-xl bg-slate-100" />
            <div className="h-20 animate-pulse rounded-xl bg-slate-100" />
          </div>
          <div className="h-36 animate-pulse rounded-xl bg-slate-100" />
        </div>
      )}

      {summary && !loadingSummary && isUnderPrep && (
        <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-900 shadow-sm print:hidden">
          <div className="flex items-center gap-2 font-bold text-amber-800">
            <svg className="h-5 w-5 text-amber-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
            <span>Under Preparation</span>
          </div>
          <p className="mt-1 text-xs">
            Summary report for <strong>{ART_CYCLE_LABELS[ART_CYCLE_TYPES[summary.type]] || summary.typeLabel}</strong> is currently under preparation.
          </p>
        </div>
      )}

      {summary && !loadingSummary && !isUnderPrep && (
        <CraftPaper>
          <CraftPage>
            <SmartArtSheet
              key={`${summary.cycleId}-${summary.type}-${view}`}
              mode={view}
              title={sheetTitle}
              subtitle={sheetSubtitle}
              procedure={
                view === 'oocyte' || summary.type === 2
                  ? sheetSubtitle || 'Frozen Oocyte Donor'
                  : ART_CYCLE_LABELS[ART_CYCLE_TYPES[summary.type]] || summary.typeLabel
              }
              cycleKind={summary.type}
              patient={patient}
              patientName={patientName}
              partner={selectedPatient?.partner || ''}
              cycleId={summary.cycleId}
              etRows={etRows}
              btRows={btRows}
              etFrozen={etFrozen}
              btFrozen={btFrozen}
              refrozenLocations={refrozenLocations}
              oocyteSummary={oocyteSummary}
              oocyteStraw={oocyteStraw}
              oocyteGamete={oocyteGamete}
              oocyteLocations={oocyteLocations}
              gameteRows={sectionRows(summary, 'Thaw Outcome').concat(sectionRows(summary, 'ER Gamete'))}
              erSemen={erSemen}
            />
          </CraftPage>
        </CraftPaper>
      )}
      </SummaryWorkspace>
    </PatientRequired>
  );
}
