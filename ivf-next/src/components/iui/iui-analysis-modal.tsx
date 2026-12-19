'use client';

import { ChangeEvent, useEffect, useMemo, useState } from 'react';
import {
  calcHsaSqaMetrics,
  isFmTicLabel,
  resolveIuiIndicationFlow,
} from '@/lib/iui-flow';
import {
  getIuiLocationDetails,
  getIuiSpermLocations,
  saveIuiAnalysisModal,
  uploadIuiMicroImage,
} from '@/lib/services/iui';
import type { SpermIdOption } from '@/lib/services-server/sperm-id-location.service';
import type {
  IuiAnalysisData,
  IuiHsaSourceOption,
  IuiLookupItem,
  IuiLookups,
} from '@/lib/types/iui';

interface IuiAnalysisModalProps {
  isOpen: boolean;
  isSecond: boolean;
  token: string | null;
  patId: number;
  satId: number;
  iuiId: string;
  iuiIdOff: string;
  iuiDate: string;
  patName: string;
  patHusbName: string;
  isLock: boolean;
  uterusIndicationText: string;
  otherFreezingId: string;
  otherSpermName: string;
  otherSemenType: 'Fresh' | 'Frozen';
  value: IuiAnalysisData;
  lookups: IuiLookups;
  hsaSources: IuiHsaSourceOption[];
  onClose: () => void;
  onApply: (updated: IuiAnalysisData, savedMessage?: string) => void;
}

const DEFAULT_MICRO_IMG = '/images/hsa/default_semen_micrograph.png';

function resolveMicroImgSrc(raw: string): string {
  const v = (raw || '').trim();
  if (!v) return DEFAULT_MICRO_IMG;
  if (/^(https?:|data:image\/|\/)/i.test(v)) return v;
  return `/media/${encodeURIComponent(v)}`;
}

const IMPRESSION_OPTIONS = [
  'Normal Sperm Parameters',
  'Oligospermia',
  'Asthenospermia',
  'Teratospermia',
  'Tetratospermia',
  'Oligo Astheno Teratospermia',
  'Oligo Astheno Tetratospermia',
  'Oligoasthenospermia',
  'Azoospermia',
  'Necrospermia',
];

function LookupSelect({
  label,
  value,
  options,
  disabled,
  onChange,
}: {
  label?: string;
  value: number | string;
  options: IuiLookupItem[];
  disabled?: boolean;
  onChange: (id: number, name: string) => void;
}) {
  return (
    <label className="block text-[11px] text-slate-600">
      {label && <span className="mb-0.5 block font-semibold">{label}</span>}
      <select
        value={String(value || 0)}
        disabled={disabled}
        onChange={(e) => {
          const id = Number(e.target.value) || 0;
          const found = options.find((o) => o.id === id);
          onChange(id, found?.name || '');
        }}
        className="h-8 w-full rounded border border-slate-300 bg-white px-2 text-xs text-slate-800 disabled:bg-slate-100 disabled:text-slate-500"
      >
        <option value="0">Select</option>
        {options.map((opt) => (
          <option key={opt.id} value={String(opt.id)}>
            {opt.name}
          </option>
        ))}
      </select>
    </label>
  );
}

export function IuiAnalysisModal({
  isOpen,
  isSecond,
  token,
  patId,
  satId,
  iuiId,
  iuiIdOff,
  iuiDate,
  patName,
  patHusbName,
  isLock,
  uterusIndicationText,
  otherFreezingId,
  otherSpermName,
  otherSemenType,
  value,
  lookups,
  hsaSources,
  onClose,
  onApply,
}: IuiAnalysisModalProps) {
  const [draft, setDraft] = useState<IuiAnalysisData>(value);
  const [idLocations, setIdLocations] = useState<SpermIdOption[]>([]);
  const [loadingIds, setLoadingIds] = useState(false);
  const [selectedHsaId, setSelectedHsaId] = useState('');
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [warning, setWarning] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setDraft(value);
    setWarning('');
    setError('');
    setSelectedHsaId('');
  }, [isOpen, value]);

  const flow = useMemo(() => resolveIuiIndicationFlow(uterusIndicationText), [uterusIndicationText]);
  const isFmTic = isFmTicLabel(uterusIndicationText) || isFmTicLabel(draft.indicationName);
  const isSqa = !isFmTic && (draft.type === 0 || flow.summaryKey === 'SQA');
  const isHsa = !isFmTic && !isSqa && (draft.type === 1 || flow.summaryKey === 'HSA');
  const isHsaOrSqa = !isSecond && (isHsa || isSqa);
  const isThawStyle =
    !isFmTic &&
    (/thaw|^tha/i.test(draft.indicationName) ||
      flow.isThaw ||
      flow.isDonor ||
      (/husb/i.test(draft.spermName) && draft.semenType === 'Frozen') ||
      /donor/i.test(draft.spermName));

  const isHusband = /husb/i.test(draft.spermName);
  const isDonor = /donor/i.test(draft.spermName) && !isHusband;
  const showSemenType = isHusband && !isHsa && !isSqa;
  const showIdLocation =
    !isHsa &&
    !isSqa &&
    (flow.idLocationNeeded || isDonor || (isHusband && draft.semenType === 'Frozen')) &&
    !(isHusband && draft.semenType === 'Fresh');

  const hasSavedVial = Boolean(value.freezingId && value.freezingId !== '0' && value.iuiaId > 0);
  const hasChosenVial = Boolean(draft.freezingId && draft.freezingId !== '0');
  const lockPreFreeze = isThawStyle && hasChosenVial;
  const lockBasic = isThawStyle && hasChosenVial && !isDonor;
  const lockAfter = isHsa;

  // Fetch frozen vial/donor ID locations whenever Sperm ID or Semen Type changes
  useEffect(() => {
    if (!isOpen || !token || !showIdLocation) {
      setIdLocations([]);
      return;
    }
    const spermText = draft.spermName || lookups.spermId.find((s) => s.id === draft.spermId)?.name || '';
    if (!spermText || /^select$/i.test(spermText)) return;
    setLoadingIds(true);
    getIuiSpermLocations(token, {
      spermIdText: spermText,
      semenType: draft.semenType,
      patId,
      satId,
      currentIuiId: iuiId,
      excludeFreezingId: otherFreezingId,
    })
      .then((rows) => {
        // Ensure currently saved freezingId stays selectable in the dropdown
        if (draft.freezingId && !rows.some((r) => r.id === draft.freezingId)) {
          setIdLocations([{ id: draft.freezingId, label: draft.freezingId, location: '' }, ...rows]);
        } else {
          setIdLocations(rows);
        }
      })
      .catch(() => setIdLocations([]))
      .finally(() => setLoadingIds(false));
  }, [
    isOpen,
    token,
    showIdLocation,
    draft.spermId,
    draft.spermName,
    draft.semenType,
    draft.freezingId,
    patId,
    satId,
    iuiId,
    otherFreezingId,
    lookups.spermId,
  ]);

  // Check frozen date warning whenever date or frozenDate changes
  useEffect(() => {
    if (!isOpen) return;
    if (draft.freezingId && draft.frozenDate && draft.date && draft.date < draft.frozenDate) {
      setWarning(
        `Warning: ${isSecond ? '2nd' : '1st'} IUI Date (${draft.date}) is earlier than the sample Frozen Date (${draft.frozenDate}).`
      );
    } else {
      setWarning('');
    }
  }, [isOpen, draft.freezingId, draft.frozenDate, draft.date, isSecond]);

  const metrics = useMemo(() => calcHsaSqaMetrics(draft), [draft]);

  if (!isOpen) return null;

  function patch(partial: Partial<IuiAnalysisData>) {
    setDraft((prev) => ({ ...prev, ...partial }));
  }

  async function handleVialChange(newId: string) {
    if (!newId) {
      patch({ freezingId: '', frozenDate: '' });
      return;
    }
    if (otherFreezingId && newId.trim().toLowerCase() === otherFreezingId.trim().toLowerCase()) {
      setError(`This Id (${newId}) is already selected for the ${isSecond ? '1st' : '2nd'} IUI analysis.`);
      return;
    }
    setError('');
    patch({ freezingId: newId });
    if (!token) return;
    const spermQuery =
      isHusband && draft.semenType === 'Frozen' ? 'Husband Cryo' : draft.spermName || 'Donor';
    try {
      const { details, frozenDate } = await getIuiLocationDetails(token, newId, spermQuery);
      const next: Partial<IuiAnalysisData> = { freezingId: newId, frozenDate };
      if (details) {
        next.bVol = Number(details.vol) || 0;
        next.bSperms = Number(details.sperms) || 0;
        next.bMotility = Number(details.motility) || 0;
        next.bProgMotility = Number(details.progMotility) || 0;
        next.bGrade1 = details.grade1 || '';
        next.bGrade2 = details.grade2 || '';
        next.bGrade3 = details.grade3 || '';
        next.bGrade4 = details.grade4 || '';
        next.bWbc = Number(details.wbc) || 0;
        next.bRbc = Number(details.rbc) || 0;
        next.bRecovery = details.recovery || '';
        if (!isDonor) {
          next.appId = Number(details.appearanceId) || 0;
          next.colId = Number(details.colourId) || 0;
          next.viscoId = Number(details.viscosityId) || 0;
          next.liqId = Number(details.liqId) || 0;
          next.bECell = Number(details.epith) || 0;
          next.bRCell = Number(details.round) || 0;
          next.bHams = Boolean(details.hams);
          next.timeOfLiq = details.timeOfLiq || '';
          next.agglutination = details.agglutination || '';
          next.antibodies = details.antibodies || '';
          next.velocity = Number(details.velocity) || 0;
          next.ph = Number(details.ph) || 0;
          next.normomorphs1 = Number(details.normomorphs1) || 0;
          next.normomorphs2 = Number(details.normomorphs2) || 100;
          next.linId = Number(details.linearity) || 0;
        } else {
          next.bECell = 0;
          next.bRCell = 0;
          next.bHams = false;
        }
      }
      patch(next);
    } catch {
      // keep selected freezingId
    }
  }

  function handleApplyHsaSource(hsaIuiId: string) {
    setSelectedHsaId(hsaIuiId);
    const src = hsaSources.find((s) => s.iuiId === hsaIuiId);
    if (!src) return;
    const a = src.analysis;
    // Copy HSA values except 24hr/48hr survival (matches FillSqaFromHsa)
    patch({
      abstinence: a.abstinence ?? draft.abstinence,
      collProbId: a.collProbId ?? draft.collProbId,
      contaminationId: a.contaminationId ?? draft.contaminationId,
      labOptId: a.labOptId ?? draft.labOptId,
      mtdId: a.mtdId ?? draft.mtdId,
      appId: a.appId ?? draft.appId,
      colId: a.colId ?? draft.colId,
      viscoId: a.viscoId ?? draft.viscoId,
      liqId: a.liqId ?? draft.liqId,
      frucId: a.frucId ?? draft.frucId,
      linId: a.linId ?? draft.linId,
      aLinearityId: a.aLinearityId ?? draft.aLinearityId,
      timeOfLiq: a.timeOfLiq ?? '',
      agglutination: a.agglutination ?? '',
      antibodies: a.antibodies ?? '',
      velocity: a.velocity ?? 0,
      ph: a.ph ?? 0,
      bVol: a.bVol ?? 0,
      bSperms: a.bSperms ?? 0,
      bMotility: a.bMotility ?? 0,
      bProgMotility: a.bProgMotility ?? 0,
      bGrade1: a.bGrade1 ?? '',
      bGrade2: a.bGrade2 ?? '',
      bGrade3: a.bGrade3 ?? '',
      bGrade4: a.bGrade4 ?? '',
      bWbc: a.bWbc ?? 0,
      bRbc: a.bRbc ?? 0,
      bECell: a.bECell ?? 0,
      bRCell: a.bRCell ?? 0,
      bRecovery: a.bRecovery ?? '',
      bHams: Boolean(a.bHams),
      normomorphs1: a.normomorphs1 ?? 0,
      normomorphs2: a.normomorphs2 ?? 100,
      abnormalForms: a.abnormalForms ?? '',
      abnormalHeads: a.abnormalHeads ?? '',
      abnormalMidpieces: a.abnormalMidpieces ?? '',
      abnormalTails: a.abnormalTails ?? '',
      excessCytoplasm: a.excessCytoplasm ?? '',
      tzi: a.tzi ?? '',
      impression: a.impression ?? '',
    });
  }

  async function handleImageUpload(
    e: ChangeEvent<HTMLInputElement>,
    field: 'microscopicImage' | 'microscopicImage24' | 'microscopicImage48',
    prefix: string
  ) {
    const file = e.target.files?.[0];
    if (!file || !token) return;
    setUploadingKey(field);
    setError('');
    try {
      const saved = await uploadIuiMicroImage(token, file, { prefix, patId, iuiId });
      patch({ [field]: saved.fileName });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setUploadingKey(null);
    }
  }

  async function handleSubmit() {
    setError('');
    if (draft.freezingId && draft.frozenDate && draft.date && draft.date < draft.frozenDate) {
      setError(
        `${isSecond ? '2nd' : '1st'} IUI Date (${draft.date}) cannot be earlier than the sample Frozen Date (${draft.frozenDate}).`
      );
      return;
    }

    // Category mix check when other analysis already selected
    if (otherSpermName && draft.spermName && !/select/i.test(otherSpermName) && !/select/i.test(draft.spermName)) {
      const h1 = /husb/i.test(draft.spermName);
      const h2 = /husb/i.test(otherSpermName);
      if (h1 !== h2) {
        setError('No mixing of Self and Donor semen in one IUI cycle. Use Self for both analyses, or Donor for both.');
        return;
      }
      if (h1 && h2 && draft.semenType !== otherSemenType) {
        setError('No mixing of Self Fresh and Self Frozen semen in one IUI cycle.');
        return;
      }
    }

    // Apply auto-calculated morphology/TZI/impression if blank in HSA/SQA
    const finalized: IuiAnalysisData = {
      ...draft,
      abnormalForms: draft.abnormalForms || metrics.autoAbnormalForms,
      tzi: draft.tzi || metrics.autoTzi,
      impression:
        draft.impression && draft.impression !== '0'
          ? draft.impression
          : metrics.suggestedImpression || draft.impression,
    };

    if (iuiId && !isLock && token) {
      setSaving(true);
      try {
        const res = await saveIuiAnalysisModal(token, {
          iuiId,
          iuiIdOff,
          iuiDate,
          patId,
          satId,
          isSecond,
          analysis: finalized,
        });
        onApply(finalized, res.message);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not save analysis.');
      } finally {
        setSaving(false);
      }
    } else {
      onApply(finalized);
    }
  }

  const displayPairName =
    isHsa || isSqa
      ? `${patHusbName || 'Husband'} H/O ${patName}`
      : `${patName} H/O ${patHusbName || '—'}`;

  const modalTitle = isSqa
    ? 'Basic Details - SQA'
    : isHsa
    ? 'Basic Details - HSA'
    : isSecond
    ? 'Basic Details - IUI-B (2nd)'
    : flow.isDouble
    ? 'Basic Details - IUI-A (1st)'
    : 'Basic Details - Single I.U.I';

  const inp = 'h-8 w-full rounded border border-slate-300 bg-white px-2 text-xs text-slate-800 disabled:bg-slate-100';
  const lbl = 'block text-[11px] font-semibold text-slate-600';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 p-2 sm:p-4 backdrop-blur-xs">
      <div className="flex max-h-[95vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-slate-200 bg-gradient-to-r from-slate-900 to-indigo-950 px-5 py-3 text-white">
          <div>
            <h3 className="text-sm font-bold uppercase tracking-wide">{modalTitle}</h3>
            <p className="text-[11px] text-slate-200">{displayPairName}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-white/15 px-3 py-1 text-xs font-bold hover:bg-white/25"
          >
            ✕ Close
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-4 text-xs">
          {error && (
            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
              {error}
            </p>
          )}
          {warning && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
              {warning}
            </p>
          )}

          {/* Top Header Grid */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-3">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-6">
              <label className={lbl}>
                Name
                <input readOnly value={displayPairName} className="mt-0.5 h-8 w-full rounded border border-slate-200 bg-slate-50 px-2 text-xs" />
              </label>

              <LookupSelect
                label="Sperm ID"
                value={draft.spermId}
                options={lookups.spermId}
                disabled={flow.lockAnalysis || hasSavedVial}
                onChange={(id, name) => patch({ spermId: id, spermName: name, freezingId: '', frozenDate: '' })}
              />

              {showSemenType && (
                <label className={lbl}>
                  Type
                  <select
                    value={draft.semenType}
                    disabled={flow.lockAnalysis}
                    onChange={(e) =>
                      patch({
                        semenType: e.target.value === 'Frozen' ? 'Frozen' : 'Fresh',
                        freezingId: '',
                        frozenDate: '',
                      })
                    }
                    className={`${inp} mt-0.5`}
                  >
                    <option value="Fresh">Fresh</option>
                    <option value="Frozen">Frozen</option>
                  </select>
                </label>
              )}

              {showIdLocation && (
                <label className={lbl}>
                  Id (Vial / Location)
                  <select
                    value={draft.freezingId}
                    disabled={hasSavedVial}
                    onChange={(e) => void handleVialChange(e.target.value)}
                    className={`${inp} mt-0.5`}
                  >
                    <option value="">{loadingIds ? 'Loading…' : 'Select'}</option>
                    {idLocations.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <LookupSelect
                label="Indication"
                value={draft.indicationId}
                options={lookups.indication}
                disabled={flow.lockAnalysis}
                onChange={(id, name) => patch({ indicationId: id, indicationName: name })}
              />

              <label className={lbl}>
                Abstinence (Days)
                <input
                  type="number"
                  value={draft.abstinence}
                  onChange={(e) => patch({ abstinence: Number(e.target.value) || 0 })}
                  className={`${inp} mt-0.5`}
                />
              </label>

              <label className={lbl}>
                Date
                <input
                  type="date"
                  value={draft.date}
                  onChange={(e) => patch({ date: e.target.value })}
                  className={`${inp} mt-0.5`}
                />
              </label>

              <LookupSelect
                label="Coll. Problem"
                value={draft.collProbId}
                options={lookups.collProb}
                onChange={(id, name) => patch({ collProbId: id, collProbName: name })}
              />

              <LookupSelect
                label="Lab Operator"
                value={draft.labOptId}
                options={lookups.labOperator}
                onChange={(id, name) => patch({ labOptId: id, labOptName: name })}
              />

              <LookupSelect
                label="Contamination"
                value={draft.contaminationId}
                options={lookups.contamination}
                onChange={(id, name) => patch({ contaminationId: id, contaminationName: name })}
              />

              <LookupSelect
                label="Method"
                value={draft.mtdId}
                options={lookups.method}
                onChange={(id, name) => patch({ mtdId: id, mtdName: name })}
              />

              {isSqa && !isSecond && (
                <label className={lbl}>
                  Load from HSA
                  <select
                    value={selectedHsaId}
                    onChange={(e) => handleApplyHsaSource(e.target.value)}
                    className={`${inp} mt-0.5 border-purple-300`}
                  >
                    <option value="">{hsaSources.length ? 'Select HSA' : 'No HSA found'}</option>
                    {hsaSources.map((s) => (
                      <option key={s.iuiId} value={s.iuiId}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>

            {/* Section 7 Preparation Details */}
            <div className="grid grid-cols-2 gap-2.5 border-t border-slate-200/80 pt-2.5 sm:grid-cols-4 lg:grid-cols-6">
              <label className={lbl}>
                Media Used
                <select
                  value={draft.mediaUsed}
                  onChange={(e) => patch({ mediaUsed: e.target.value })}
                  className={`${inp} mt-0.5`}
                >
                  <option value="">Select</option>
                  {lookups.iuiMedia.map((m) => (
                    <option key={m.id} value={m.name}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className={lbl}>
                Media Lot No.
                <input
                  value={draft.mediaLotNo}
                  maxLength={100}
                  onChange={(e) => patch({ mediaLotNo: e.target.value })}
                  className={`${inp} mt-0.5`}
                />
              </label>

              <label className={lbl}>
                Washes
                <input
                  value={draft.washes}
                  maxLength={50}
                  onChange={(e) => patch({ washes: e.target.value })}
                  className={`${inp} mt-0.5`}
                />
              </label>

              <label className={lbl}>
                Centrifugation
                <select
                  value={draft.centrifugation}
                  onChange={(e) => patch({ centrifugation: e.target.value })}
                  className={`${inp} mt-0.5`}
                >
                  <option value="">Select</option>
                  {lookups.centrifugation.map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className={lbl}>
                Suitable for IUI
                <select
                  value={draft.finalSuitable}
                  onChange={(e) => patch({ finalSuitable: e.target.value })}
                  className={`${inp} mt-0.5`}
                >
                  <option value="Yes">Yes</option>
                  <option value="No">No</option>
                </select>
              </label>

              <label className={lbl}>
                Decided By
                <select
                  value={draft.finalDecidedBy}
                  onChange={(e) => patch({ finalDecidedBy: e.target.value })}
                  className={`${inp} mt-0.5`}
                >
                  <option value="">Select</option>
                  {lookups.labOperator.map((op) => (
                    <option key={op.id} value={op.name}>
                      {op.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className={`${lbl} col-span-2 sm:col-span-4 lg:col-span-6`}>
                Remarks
                <input
                  value={draft.remarks}
                  maxLength={500}
                  onChange={(e) => patch({ remarks: e.target.value })}
                  className={`${inp} mt-0.5`}
                />
              </label>
            </div>
          </div>

          {/* Mode Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
            <div className="flex items-center gap-4">
              <span className="font-bold text-slate-600">Type:</span>
              {[
                { val: 0, label: 'SQA' },
                { val: 1, label: 'HSA' },
                { val: 2, label: 'IUI' },
              ].map((opt) => (
                <label key={opt.val} className="flex items-center gap-1.5 font-semibold text-slate-700">
                  <input
                    type="radio"
                    name={`iuiType-${isSecond ? '2' : '1'}`}
                    checked={draft.type === opt.val}
                    disabled={flow.lockAnalysis}
                    onChange={() => patch({ type: opt.val })}
                  />
                  {opt.label}
                </label>
              ))}
            </div>
            <div className="flex items-center gap-2 font-semibold text-slate-700">
              <span>Where to Use:</span>
              <span className="rounded bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                ✓ {draft.whereToUse || 'IUI'}
              </span>
            </div>
          </div>

          {/* LAYOUT A: HSA / SQA 3-COLUMN WHO 2021 CARD LAYOUT */}
          {isHsaOrSqa ? (
            <div className="space-y-4">
              <div className="grid gap-3 lg:grid-cols-3">
                {/* Column 1: Sample Characteristics + Survival (SQA) */}
                <div className="space-y-3">
                  <div className="overflow-hidden rounded-xl border border-slate-300">
                    <div className="border-b border-slate-300 bg-slate-100 px-3 py-1.5 text-[11px] font-bold uppercase text-slate-800">
                      Sample Characteristics
                    </div>
                    <table className="w-full text-xs">
                      <tbody className="divide-y divide-slate-200">
                        <tr>
                          <td className="w-2/5 px-2.5 py-1.5 font-medium">Appearance</td>
                          <td className="px-2 py-1">
                            <LookupSelect value={draft.appId} options={lookups.appearance} onChange={(id) => patch({ appId: id })} />
                          </td>
                        </tr>
                        <tr>
                          <td className="px-2.5 py-1.5 font-medium">Colour</td>
                          <td className="px-2 py-1">
                            <LookupSelect value={draft.colId} options={lookups.colour} onChange={(id) => patch({ colId: id })} />
                          </td>
                        </tr>
                        <tr>
                          <td className="px-2.5 py-1.5 font-medium">Volume (ml)</td>
                          <td className="px-2 py-1">
                            <input
                              type="number"
                              step="0.1"
                              value={draft.bVol}
                              onChange={(e) => patch({ bVol: Number(e.target.value) || 0 })}
                              className={inp}
                            />
                          </td>
                        </tr>
                        <tr>
                          <td className="px-2.5 py-1.5 font-medium">Viscosity</td>
                          <td className="px-2 py-1">
                            <LookupSelect value={draft.viscoId} options={lookups.viscosity} onChange={(id) => patch({ viscoId: id })} />
                          </td>
                        </tr>
                        <tr>
                          <td className="px-2.5 py-1.5 font-medium">Liquefaction</td>
                          <td className="px-2 py-1">
                            <LookupSelect value={draft.liqId} options={lookups.liquefaction} onChange={(id) => patch({ liqId: id })} />
                          </td>
                        </tr>
                        <tr>
                          <td className="px-2.5 py-1.5 font-medium">Liq. Time (Min)</td>
                          <td className="px-2 py-1">
                            <input value={draft.timeOfLiq} onChange={(e) => patch({ timeOfLiq: e.target.value })} className={inp} />
                          </td>
                        </tr>
                        <tr>
                          <td className="px-2.5 py-1.5 font-medium">pH</td>
                          <td className="px-2 py-1">
                            <input
                              type="number"
                              step="0.1"
                              value={draft.ph}
                              onChange={(e) => patch({ ph: Number(e.target.value) || 0 })}
                              className={inp}
                            />
                          </td>
                        </tr>
                        <tr>
                          <td className="px-2.5 py-1.5 font-medium">Fructose</td>
                          <td className="px-2 py-1">
                            <LookupSelect value={draft.frucId} options={lookups.fructose} onChange={(id) => patch({ frucId: id })} />
                          </td>
                        </tr>
                        <tr>
                          <td className="px-2.5 py-1.5 font-medium">Agglutination</td>
                          <td className="px-2 py-1">
                            <input value={draft.agglutination} onChange={(e) => patch({ agglutination: e.target.value })} className={inp} />
                          </td>
                        </tr>
                        <tr>
                          <td className="px-2.5 py-1.5 font-medium">Antibodies</td>
                          <td className="px-2 py-1">
                            <input value={draft.antibodies} onChange={(e) => patch({ antibodies: e.target.value })} className={inp} />
                          </td>
                        </tr>
                        <tr>
                          <td className="px-2.5 py-1.5 font-medium">Velocity (r/Sec)</td>
                          <td className="px-2 py-1">
                            <input
                              type="number"
                              value={draft.velocity}
                              onChange={(e) => patch({ velocity: Number(e.target.value) || 0 })}
                              className={inp}
                            />
                          </td>
                        </tr>
                        <tr>
                          <td className="px-2.5 py-1.5 font-medium">Linearity</td>
                          <td className="px-2 py-1">
                            <LookupSelect
                              value={draft.linId}
                              options={lookups.linearity}
                              onChange={(id, name) => patch({ linId: id, linName: name })}
                            />
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  {isSqa && (
                    <div className="overflow-hidden rounded-xl border border-emerald-300">
                      <div className="border-b border-emerald-300 bg-emerald-50 px-3 py-1.5 text-[11px] font-bold uppercase text-emerald-900">
                        Semen Qualitative Analysis - Survival
                      </div>
                      <div className="grid grid-cols-2 gap-3 p-3">
                        <label className={lbl}>
                          After 24 Hours (%)
                          <input
                            type="number"
                            value={draft.s24Hr}
                            onChange={(e) => patch({ s24Hr: Number(e.target.value) || 0 })}
                            className={`${inp} mt-1`}
                          />
                        </label>
                        <label className={lbl}>
                          After 48 Hours (%)
                          <input
                            type="number"
                            value={draft.s48Hr}
                            onChange={(e) => patch({ s48Hr: Number(e.target.value) || 0 })}
                            className={`${inp} mt-1`}
                          />
                        </label>
                      </div>
                    </div>
                  )}
                </div>

                {/* Column 2: Sperm Concentration & Motility + Motility Summary */}
                <div className="space-y-3">
                  <div className="overflow-hidden rounded-xl border border-slate-300">
                    <div className="border-b border-slate-300 bg-slate-100 px-3 py-1.5 text-[11px] font-bold uppercase text-slate-800">
                      Sperm Concentration &amp; Motility
                    </div>
                    <table className="w-full text-xs">
                      <tbody className="divide-y divide-slate-200">
                        <tr>
                          <td className="w-1/2 px-2.5 py-1.5 font-medium">Concentration (M/ml)</td>
                          <td className="px-2 py-1">
                            <input
                              type="number"
                              step="0.1"
                              value={draft.bSperms}
                              onChange={(e) => patch({ bSperms: Number(e.target.value) || 0 })}
                              className={inp}
                            />
                          </td>
                        </tr>
                        <tr>
                          <td className="px-2.5 py-1.5 font-medium">Total Sperm No. (M)</td>
                          <td className="px-2 py-1">
                            <input readOnly value={metrics.totalSpermNo} className="h-7 w-full rounded border border-slate-200 bg-slate-100 px-2 text-xs font-bold" />
                          </td>
                        </tr>
                        <tr>
                          <td className="px-2.5 py-1.5 font-medium">Total Motility (%)</td>
                          <td className="px-2 py-1">
                            <input
                              type="number"
                              value={draft.bMotility}
                              onChange={(e) => patch({ bMotility: Number(e.target.value) || 0 })}
                              className={inp}
                            />
                          </td>
                        </tr>
                        <tr>
                          <td className="px-2.5 py-1.5 font-medium">Prog. Motility (%)</td>
                          <td className="px-2 py-1">
                            <input
                              type="number"
                              value={draft.bProgMotility}
                              onChange={(e) => patch({ bProgMotility: Number(e.target.value) || 0 })}
                              className={inp}
                            />
                          </td>
                        </tr>
                        <tr>
                          <td className="px-2.5 py-1.5 font-medium">Grade I (Rapid) %</td>
                          <td className="px-2 py-1">
                            <input value={draft.bGrade1} onChange={(e) => patch({ bGrade1: e.target.value })} className={inp} />
                          </td>
                        </tr>
                        <tr>
                          <td className="px-2.5 py-1.5 font-medium">Grade II (Slow) %</td>
                          <td className="px-2 py-1">
                            <input value={draft.bGrade2} onChange={(e) => patch({ bGrade2: e.target.value })} className={inp} />
                          </td>
                        </tr>
                        <tr>
                          <td className="px-2.5 py-1.5 font-medium">Grade III (Slug.) %</td>
                          <td className="px-2 py-1">
                            <input value={draft.bGrade3} onChange={(e) => patch({ bGrade3: e.target.value })} className={inp} />
                          </td>
                        </tr>
                        <tr>
                          <td className="px-2.5 py-1.5 font-medium">Grade IV (NP) %</td>
                          <td className="px-2 py-1">
                            <input value={draft.bGrade4} onChange={(e) => patch({ bGrade4: e.target.value })} className={inp} />
                          </td>
                        </tr>
                        <tr>
                          <td className="px-2.5 py-1.5 font-medium">Immotile (%)</td>
                          <td className="px-2 py-1">
                            <input readOnly value={metrics.immotile} className="h-7 w-full rounded border border-slate-200 bg-slate-100 px-2 text-xs font-bold" />
                          </td>
                        </tr>
                        <tr>
                          <td className="px-2.5 py-1.5 font-bold text-[#d90429]">TMSC (M)</td>
                          <td className="px-2 py-1">
                            <input readOnly value={metrics.tmsc} className="h-7 w-full rounded border border-red-300 bg-red-50 px-2 text-xs font-bold text-[#d90429]" />
                          </td>
                        </tr>
                        <tr>
                          <td className="px-2.5 py-1.5 font-bold text-[#0066cc]">PMSC (M)</td>
                          <td className="px-2 py-1">
                            <input readOnly value={metrics.pmsc} className="h-7 w-full rounded border border-blue-300 bg-blue-50 px-2 text-xs font-bold text-[#0066cc]" />
                          </td>
                        </tr>
                        <tr>
                          <td className="px-2.5 py-1.5 font-medium">Trial Swim-Up</td>
                          <td className="px-2 py-1 flex items-center gap-2">
                            <input value={draft.bRecovery} onChange={(e) => patch({ bRecovery: e.target.value })} className={inp} />
                            <label className="flex shrink-0 items-center gap-1 text-[11px] font-semibold">
                              <input type="checkbox" checked={draft.bHams} onChange={(e) => patch({ bHams: e.target.checked })} />
                              Ham&apos;s
                            </label>
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  <div className="overflow-hidden rounded-xl border border-slate-300">
                    <div className="border-b border-slate-300 bg-slate-100 px-3 py-1.5 text-[11px] font-bold uppercase text-slate-800">
                      Motility Summary
                    </div>
                    <table className="w-full text-xs">
                      <tbody className="divide-y divide-slate-200">
                        <tr>
                          <td className="px-2.5 py-1.5 font-medium">Progressive (I+II+III)</td>
                          <td className="px-2 py-1 font-bold">{metrics.motProg ? `${metrics.motProg}%` : '—'}</td>
                        </tr>
                        <tr>
                          <td className="px-2.5 py-1.5 font-medium">Non-Progressive (IV)</td>
                          <td className="px-2 py-1 font-bold">{metrics.motNonProg ? `${metrics.motNonProg}%` : '—'}</td>
                        </tr>
                        <tr>
                          <td className="px-2.5 py-1.5 font-medium">Immotile</td>
                          <td className="px-2 py-1 font-bold">{metrics.motImmotile ? `${metrics.motImmotile}%` : '—'}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Column 3: Microscopy + Morphology (Strict Kruger) + Impression */}
                <div className="space-y-3">
                  <div className="overflow-hidden rounded-xl border border-slate-300">
                    <div className="border-b border-slate-300 bg-slate-100 px-3 py-1.5 text-[11px] font-bold uppercase text-slate-800">
                      Microscopy (/HPF)
                    </div>
                    <div className="grid grid-cols-2 gap-2 p-2.5">
                      <label className={lbl}>
                        WBC
                        <input type="number" value={draft.bWbc} onChange={(e) => patch({ bWbc: Number(e.target.value) || 0 })} className={`${inp} mt-0.5`} />
                      </label>
                      <label className={lbl}>
                        RBC
                        <input type="number" value={draft.bRbc} onChange={(e) => patch({ bRbc: Number(e.target.value) || 0 })} className={`${inp} mt-0.5`} />
                      </label>
                      <label className={lbl}>
                        Epithelial Cells
                        <input type="number" value={draft.bECell} onChange={(e) => patch({ bECell: Number(e.target.value) || 0 })} className={`${inp} mt-0.5`} />
                      </label>
                      <label className={lbl}>
                        Round Cells
                        <input type="number" value={draft.bRCell} onChange={(e) => patch({ bRCell: Number(e.target.value) || 0 })} className={`${inp} mt-0.5`} />
                      </label>
                    </div>
                  </div>

                  <div className="overflow-hidden rounded-xl border border-slate-300">
                    <div className="border-b border-slate-300 bg-slate-100 px-3 py-1.5 text-[11px] font-bold uppercase text-slate-800">
                      Morphology (Strict Kruger)
                    </div>
                    <table className="w-full text-xs">
                      <tbody className="divide-y divide-slate-200">
                        <tr>
                          <td className="w-3/5 px-2.5 py-1 font-medium">Normal Forms (%)</td>
                          <td className="px-2 py-1">
                            <input
                              type="number"
                              value={draft.normomorphs1}
                              onChange={(e) => {
                                const norm = Number(e.target.value) || 0;
                                patch({
                                  normomorphs1: norm,
                                  abnormalForms: norm > 0 ? String(Math.max(0, 100 - norm)) : draft.abnormalForms,
                                });
                              }}
                              className={inp}
                            />
                          </td>
                        </tr>
                        <tr>
                          <td className="px-2.5 py-1 font-medium">Abnormal Forms (X) %</td>
                          <td className="px-2 py-1">
                            <input
                              value={draft.abnormalForms}
                              placeholder={metrics.autoAbnormalForms}
                              onChange={(e) => patch({ abnormalForms: e.target.value })}
                              className={inp}
                            />
                          </td>
                        </tr>
                        <tr>
                          <td className="px-2.5 py-1 font-medium">Abnormal Heads (C) %</td>
                          <td className="px-2 py-1">
                            <input value={draft.abnormalHeads} onChange={(e) => patch({ abnormalHeads: e.target.value })} className={inp} />
                          </td>
                        </tr>
                        <tr>
                          <td className="px-2.5 py-1 font-medium">Abnormal Midpieces (P) %</td>
                          <td className="px-2 py-1">
                            <input value={draft.abnormalMidpieces} onChange={(e) => patch({ abnormalMidpieces: e.target.value })} className={inp} />
                          </td>
                        </tr>
                        <tr>
                          <td className="px-2.5 py-1 font-medium">Abnormal Tails (Q) %</td>
                          <td className="px-2 py-1">
                            <input value={draft.abnormalTails} onChange={(e) => patch({ abnormalTails: e.target.value })} className={inp} />
                          </td>
                        </tr>
                        <tr>
                          <td className="px-2.5 py-1 font-medium">Residual Cytoplasm %</td>
                          <td className="px-2 py-1">
                            <input value={draft.excessCytoplasm} onChange={(e) => patch({ excessCytoplasm: e.target.value })} className={inp} />
                          </td>
                        </tr>
                        <tr>
                          <td className="px-2.5 py-1 font-medium">TZI Index</td>
                          <td className="px-2 py-1 flex items-center gap-1">
                            <input
                              value={draft.tzi || metrics.autoTzi}
                              onChange={(e) => patch({ tzi: e.target.value })}
                              className={inp}
                            />
                            <button
                              type="button"
                              onClick={() => patch({ tzi: metrics.autoTzi, abnormalForms: draft.abnormalForms || metrics.autoAbnormalForms })}
                              className="rounded border border-slate-300 bg-slate-100 px-1.5 py-1 text-[10px] font-bold hover:bg-slate-200"
                            >
                              Calc
                            </button>
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  <div className="rounded-xl border border-slate-300 bg-slate-50 p-2.5 space-y-1.5">
                    <label className={lbl}>
                      Impression (WHO 2021)
                      <select
                        value={draft.impression || metrics.suggestedImpression || '0'}
                        onChange={(e) => patch({ impression: e.target.value })}
                        className={`${inp} mt-1`}
                      >
                        <option value="0">Select</option>
                        {IMPRESSION_OPTIONS.map((imp) => (
                          <option key={imp} value={imp}>
                            {imp}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="flex flex-wrap justify-between gap-1 border-t border-dashed border-slate-300 pt-1 text-[10px] text-slate-500">
                      <span><b className="text-[#d90429]">TMSC:</b> Vol×Conc×TM/100</span>
                      <span><b className="text-[#0066cc]">PMSC:</b> Conc×PM/100</span>
                      <span><b className="text-purple-700">TZI:</b> (C+P+Q)/X</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Microscopic Image Uploaders */}
              <div className={`grid gap-3 ${isSqa ? 'md:grid-cols-3' : 'md:grid-cols-1 max-w-sm'}`}>
                <div className="rounded-xl border border-slate-200 bg-white p-3">
                  <div className="mb-2 flex items-center justify-between rounded bg-[#1b3a8c] px-2.5 py-1 text-[11px] font-bold text-white">
                    <span>{isSqa ? '1. PRELIMINARY' : 'MICROSCOPIC IMAGE'}</span>
                    <span className="rounded bg-white/20 px-1.5 py-0.5 text-[10px]">{isSqa ? 'Survival' : '400x'}</span>
                  </div>
                  <div className="flex flex-col items-center gap-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={resolveMicroImgSrc(draft.microscopicImage)}
                      alt="Preliminary semen micrograph"
                      className="h-28 w-44 rounded border border-slate-200 object-cover"
                    />
                    <input
                      type="file"
                      accept="image/*"
                      disabled={uploadingKey === 'microscopicImage'}
                      onChange={(e) => void handleImageUpload(e, 'microscopicImage', 'HSA_Micro')}
                      className="w-full text-[11px]"
                    />
                  </div>
                </div>

                {isSqa && (
                  <>
                    <div className="rounded-xl border border-slate-200 bg-white p-3">
                      <div className="mb-2 flex items-center justify-between rounded bg-[#1b3a8c] px-2.5 py-1 text-[11px] font-bold text-white">
                        <span>2. AFTER 24 HRS</span>
                        <span className="rounded bg-white/20 px-1.5 py-0.5 text-[10px]">Survival</span>
                      </div>
                      <div className="flex flex-col items-center gap-2">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={resolveMicroImgSrc(draft.microscopicImage24)}
                          alt="After 24 hrs semen micrograph"
                          className="h-28 w-44 rounded border border-slate-200 object-cover"
                        />
                        <input
                          type="file"
                          accept="image/*"
                          disabled={uploadingKey === 'microscopicImage24'}
                          onChange={(e) => void handleImageUpload(e, 'microscopicImage24', 'SQA_Micro24')}
                          className="w-full text-[11px]"
                        />
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-white p-3">
                      <div className="mb-2 flex items-center justify-between rounded bg-[#1b3a8c] px-2.5 py-1 text-[11px] font-bold text-white">
                        <span>3. AFTER 48 HRS</span>
                        <span className="rounded bg-white/20 px-1.5 py-0.5 text-[10px]">Survival</span>
                      </div>
                      <div className="flex flex-col items-center gap-2">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={resolveMicroImgSrc(draft.microscopicImage48)}
                          alt="After 48 hrs semen micrograph"
                          className="h-28 w-44 rounded border border-slate-200 object-cover"
                        />
                        <input
                          type="file"
                          accept="image/*"
                          disabled={uploadingKey === 'microscopicImage48'}
                          onChange={(e) => void handleImageUpload(e, 'microscopicImage48', 'SQA_Micro48')}
                          className="w-full text-[11px]"
                        />
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          ) : (
            /* LAYOUT B: REGULAR IUI (SINGLE / DOUBLE / THAW / DONOR) 3-COLUMN LAYOUT */
            <div className="grid gap-3 lg:grid-cols-3">
              {/* Column 1: Basic Details */}
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
                <div className="border-b border-slate-100 bg-slate-50 px-3 py-2 text-xs font-bold uppercase tracking-wide text-slate-800">
                  Basic Details
                </div>
                <div className="grid grid-cols-2 gap-2 p-3">
                  <LookupSelect
                    label="Appearance"
                    value={draft.appId}
                    options={lookups.appearance}
                    disabled={lockBasic}
                    onChange={(id) => patch({ appId: id })}
                  />
                  <LookupSelect
                    label="Colour"
                    value={draft.colId}
                    options={lookups.colour}
                    disabled={lockBasic}
                    onChange={(id) => patch({ colId: id })}
                  />
                  <LookupSelect
                    label="Viscosity"
                    value={draft.viscoId}
                    options={lookups.viscosity}
                    disabled={lockBasic}
                    onChange={(id) => patch({ viscoId: id })}
                  />
                  <label className={lbl}>
                    Normomorphs (%)
                    <div className="mt-0.5 flex items-center gap-1">
                      <input
                        type="number"
                        disabled={lockBasic}
                        value={draft.normomorphs1}
                        onChange={(e) => patch({ normomorphs1: Number(e.target.value) || 0 })}
                        className="h-8 w-full rounded border border-slate-300 px-1.5 text-center text-xs disabled:bg-slate-100"
                      />
                      <span>/</span>
                      <input
                        type="number"
                        disabled={lockBasic}
                        value={draft.normomorphs2}
                        onChange={(e) => patch({ normomorphs2: Number(e.target.value) || 0 })}
                        className="h-8 w-full rounded border border-slate-300 px-1.5 text-center text-xs disabled:bg-slate-100"
                      />
                    </div>
                  </label>
                  <LookupSelect
                    label="Liquefaction"
                    value={draft.liqId}
                    options={lookups.liquefaction}
                    disabled={lockBasic}
                    onChange={(id) => patch({ liqId: id })}
                  />
                  <label className={lbl}>
                    Time of Lique. (Min)
                    <input
                      disabled={lockBasic}
                      value={draft.timeOfLiq}
                      onChange={(e) => patch({ timeOfLiq: e.target.value })}
                      className={`${inp} mt-0.5`}
                    />
                  </label>
                  <label className={lbl}>
                    Agglutination
                    <input
                      disabled={lockBasic}
                      value={draft.agglutination}
                      onChange={(e) => patch({ agglutination: e.target.value })}
                      className={`${inp} mt-0.5`}
                    />
                  </label>
                  <label className={lbl}>
                    Antibodies
                    <input
                      disabled={lockBasic}
                      value={draft.antibodies}
                      onChange={(e) => patch({ antibodies: e.target.value })}
                      className={`${inp} mt-0.5`}
                    />
                  </label>
                  <LookupSelect
                    label="Fructose"
                    value={draft.frucId}
                    options={lookups.fructose}
                    disabled={lockBasic}
                    onChange={(id) => patch({ frucId: id })}
                  />
                  <LookupSelect
                    label="Linearity"
                    value={draft.linId}
                    options={lookups.linearity}
                    disabled={lockBasic}
                    onChange={(id, name) => patch({ linId: id, linName: name })}
                  />
                  <label className={lbl}>
                    Velocity (r/Sec)
                    <input
                      type="number"
                      disabled={lockBasic}
                      value={draft.velocity}
                      onChange={(e) => patch({ velocity: Number(e.target.value) || 0 })}
                      className={`${inp} mt-0.5`}
                    />
                  </label>
                  <label className={lbl}>
                    pH
                    <input
                      type="number"
                      step="0.1"
                      disabled={lockBasic}
                      value={draft.ph}
                      onChange={(e) => patch({ ph: Number(e.target.value) || 0 })}
                      className={`${inp} mt-0.5`}
                    />
                  </label>
                </div>
              </div>

              {/* Column 2: Before Processing / Pre freezing */}
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
                <div className="border-b border-slate-100 bg-slate-50 px-3 py-2 text-xs font-bold uppercase tracking-wide text-slate-800">
                  {isThawStyle ? 'Pre freezing' : 'Before Processing'}
                </div>
                <div className="grid grid-cols-2 gap-2 p-3">
                  <label className={lbl}>
                    Vol (ml.)
                    <input
                      type="number"
                      step="0.1"
                      disabled={lockPreFreeze}
                      value={draft.bVol}
                      onChange={(e) => patch({ bVol: Number(e.target.value) || 0 })}
                      className={`${inp} mt-0.5`}
                    />
                  </label>
                  <label className={lbl}>
                    Total Sperms (M/ml)
                    <input
                      type="number"
                      step="0.1"
                      disabled={lockPreFreeze}
                      value={draft.bSperms}
                      onChange={(e) => patch({ bSperms: Number(e.target.value) || 0 })}
                      className={`${inp} mt-0.5`}
                    />
                  </label>
                  <label className={lbl}>
                    Total Motility (%)
                    <input
                      type="number"
                      disabled={lockPreFreeze}
                      value={draft.bMotility}
                      onChange={(e) => patch({ bMotility: Number(e.target.value) || 0 })}
                      className={`${inp} mt-0.5`}
                    />
                  </label>
                  <label className={lbl}>
                    Prog. Motility (%)
                    <input
                      type="number"
                      disabled={lockPreFreeze}
                      value={draft.bProgMotility}
                      onChange={(e) => patch({ bProgMotility: Number(e.target.value) || 0 })}
                      className={`${inp} mt-0.5`}
                    />
                  </label>
                  <label className={lbl}>
                    Grade I
                    <input disabled={lockPreFreeze} value={draft.bGrade1} onChange={(e) => patch({ bGrade1: e.target.value })} className={`${inp} mt-0.5`} />
                  </label>
                  <label className={lbl}>
                    WBC
                    <input type="number" disabled={lockPreFreeze} value={draft.bWbc} onChange={(e) => patch({ bWbc: Number(e.target.value) || 0 })} className={`${inp} mt-0.5`} />
                  </label>
                  <label className={lbl}>
                    Grade II
                    <input disabled={lockPreFreeze} value={draft.bGrade2} onChange={(e) => patch({ bGrade2: e.target.value })} className={`${inp} mt-0.5`} />
                  </label>
                  <label className={lbl}>
                    RBC
                    <input type="number" disabled={lockPreFreeze} value={draft.bRbc} onChange={(e) => patch({ bRbc: Number(e.target.value) || 0 })} className={`${inp} mt-0.5`} />
                  </label>
                  <label className={lbl}>
                    Grade III
                    <input disabled={lockPreFreeze} value={draft.bGrade3} onChange={(e) => patch({ bGrade3: e.target.value })} className={`${inp} mt-0.5`} />
                  </label>
                  <label className={lbl}>
                    Epith Cell
                    <input type="number" disabled={lockPreFreeze} value={draft.bECell} onChange={(e) => patch({ bECell: Number(e.target.value) || 0 })} className={`${inp} mt-0.5`} />
                  </label>
                  <label className={lbl}>
                    Grade IV
                    <input disabled={lockPreFreeze} value={draft.bGrade4} onChange={(e) => patch({ bGrade4: e.target.value })} className={`${inp} mt-0.5`} />
                  </label>
                  <label className={lbl}>
                    Round Cell
                    <input type="number" disabled={lockPreFreeze} value={draft.bRCell} onChange={(e) => patch({ bRCell: Number(e.target.value) || 0 })} className={`${inp} mt-0.5`} />
                  </label>
                  <label className={lbl}>
                    Trial Swim Up
                    <input disabled={lockPreFreeze} value={draft.bRecovery} onChange={(e) => patch({ bRecovery: e.target.value })} className={`${inp} mt-0.5`} />
                  </label>
                  <label className="flex items-end gap-2 pb-1.5 text-xs font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      disabled={lockPreFreeze}
                      checked={draft.bHams}
                      onChange={(e) => patch({ bHams: e.target.checked })}
                    />
                    Ham&apos;s
                  </label>
                </div>
              </div>

              {/* Column 3: After Processing / Post Thaw */}
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
                <div className="border-b border-slate-100 bg-slate-50 px-3 py-2 text-xs font-bold uppercase tracking-wide text-slate-800">
                  {isThawStyle ? 'Post Thaw' : 'After Processing'}
                </div>
                <div className="grid grid-cols-2 gap-2 p-3">
                  <label className={lbl}>
                    Vol (ml.)
                    <input
                      type="number"
                      step="0.1"
                      disabled={lockAfter}
                      value={draft.aVol}
                      onChange={(e) => patch({ aVol: Number(e.target.value) || 0 })}
                      className={`${inp} mt-0.5`}
                    />
                  </label>
                  <label className={lbl}>
                    Conc. Total Sperms (M/ml)
                    <input
                      type="number"
                      disabled={lockAfter}
                      value={draft.aSperms}
                      onChange={(e) => patch({ aSperms: Number(e.target.value) || 0 })}
                      className={`${inp} mt-0.5`}
                    />
                  </label>
                  <label className={lbl}>
                    Total Motility (%)
                    <input
                      type="number"
                      disabled={lockAfter}
                      value={draft.aMotility}
                      onChange={(e) => patch({ aMotility: Number(e.target.value) || 0 })}
                      className={`${inp} mt-0.5`}
                    />
                  </label>
                  <label className={lbl}>
                    Prog. Motility (%)
                    <input
                      type="number"
                      disabled={lockAfter}
                      value={draft.aProgMotility}
                      onChange={(e) => patch({ aProgMotility: Number(e.target.value) || 0 })}
                      className={`${inp} mt-0.5`}
                    />
                  </label>
                  <label className={lbl}>
                    Grade I
                    <input disabled={lockAfter} value={draft.aGrade1} onChange={(e) => patch({ aGrade1: e.target.value })} className={`${inp} mt-0.5`} />
                  </label>
                  <label className={lbl}>
                    Grade II
                    <input disabled={lockAfter} value={draft.aGrade2} onChange={(e) => patch({ aGrade2: e.target.value })} className={`${inp} mt-0.5`} />
                  </label>
                  <label className={lbl}>
                    Grade III
                    <input disabled={lockAfter} value={draft.aGrade3} onChange={(e) => patch({ aGrade3: e.target.value })} className={`${inp} mt-0.5`} />
                  </label>
                  <label className={lbl}>
                    Grade IV
                    <input disabled={lockAfter} value={draft.aGrade4} onChange={(e) => patch({ aGrade4: e.target.value })} className={`${inp} mt-0.5`} />
                  </label>
                  <div className="col-span-2">
                    <LookupSelect
                      label="Linearity"
                      value={draft.aLinearityId}
                      options={lookups.linearity}
                      disabled={lockAfter}
                      onChange={(id) => patch({ aLinearityId: String(id) })}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-5 py-3">
          <span className="text-[11px] text-slate-500">
            {iuiId ? 'Click Submit to update labels and persist preparation / post-thaw values immediately.' : 'Click Submit to apply values to this new IUI cycle.'}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 bg-white px-4 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              Close
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSubmit()}
              className="rounded-lg bg-brand-primary px-5 py-1.5 text-xs font-bold text-white hover:bg-brand-dark disabled:opacity-50"
            >
              {saving ? 'Saving…' : 'Submit'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
