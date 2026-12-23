'use client';

import { useEffect, useState } from 'react';
import { ModuleAlerts, PatientRequired, usePatientIds } from '@/components/clinical/clinical-shared';
import { dash, fieldDate, val } from '@/components/reports/clinical-report';
import { SummaryWorkspace } from '@/components/reports/summary-workspace';
import {
  CraftDonut,
  CraftFooter,
  CraftHeader,
  CraftPage,
  CraftPairs,
  CraftPaper,
  CraftSection,
  CraftSignatures,
  CraftStatus,
  CraftTable,
  CraftWhoHead,
  CraftWhoRow,
  prettyDateTime,
  prettyTime,
  toNumber,
} from '@/components/reports/craft-report';
import { useAuth } from '@/contexts/auth-context';
import { ApiError } from '@/lib/api';
import { listIuiReportIds, loadIuiSummary, type IuiReportId, type IuiSummaryResult } from '@/lib/services/reports';
import type { ReportRow } from '@/lib/types/reports';

export interface IuiReportContext {
  patientName: string;
  uhid: string;
  partner: string;
  age: string;
}

type ReportVariant = 'HSA' | 'SQA' | 'TIC' | 'IUI';

function reportVariant(indication: string): ReportVariant {
  const text = indication.toUpperCase().replace(/\s+/g, '');
  if (text.includes('HSA')) return 'HSA';
  if (text.includes('SQA')) return 'SQA';
  if (text.includes('TIC')) return 'TIC';
  return 'IUI';
}

function buildIuiMainTitle(indication: string, spermName: string, isDouble: boolean): string {
  const text = (indication || '').trim();
  const sperm = (spermName || '').trim();
  const isThaw = /thaw/i.test(text);
  const dbl = isDouble || /double/i.test(text);
  const isDonor = /donor/i.test(text) || /donor/i.test(sperm);
  const isHusband = /husband/i.test(text) || (!isDonor && (/husband/i.test(sperm) || /self/i.test(sperm)));
  const tags: string[] = [];
  if (isThaw) tags.push('THAW');
  tags.push(dbl ? 'DOUBLE' : 'SINGLE');
  if (isDonor) tags.push('DONOR');
  else if (isHusband) tags.push('HUSBAND');
  return `INTRAUTERINE INSEMINATION (IUI) - ${tags.join(' ')}`;
}

function n(row: ReportRow | undefined, ...keys: string[]): number | null {
  return toNumber(val(row, ...keys));
}

function whoOk(value: number | null, min?: number, max?: number): boolean | null {
  if (value == null) return null;
  if (min != null && value < min) return false;
  if (max != null && value > max) return false;
  return true;
}

function fixed(value: number | null, digits = 2): string {
  if (value == null) return '';
  return Number.isInteger(value) ? String(value) : value.toFixed(digits);
}

function withUnit(text: string, unit: string): string {
  return text.trim() ? `${text} ${unit}` : '';
}

function morphologyText(row: ReportRow | undefined): string {
  const a = val(row, 'IUIANMPH1');
  const b = val(row, 'IUIANMPH2');
  if (!a && !b) return '';
  return b && b !== a ? `${a || 0} - ${b}` : a;
}

function gradeFourFallback(row: ReportRow | undefined, gradeKey: string, motKey: string): string {
  const g4 = val(row, gradeKey);
  if (g4) return g4;
  const mot = n(row, motKey);
  if (mot == null) return '';
  return fixed(Math.max(0, 100 - mot), 1);
}

function ReportNote({ html, fallback }: { html: string; fallback?: string }) {
  const clean = (html || '').replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '').trim();
  if (!clean) return <p className="text-[9px] text-slate-500">{fallback || '—'}</p>;
  return (
    <div
      className="text-[9px] leading-[12px] text-slate-800 [&_p]:my-0"
      dangerouslySetInnerHTML={{ __html: clean }}
    />
  );
}

/** WHO 2021 lower reference limits used for the impression. */
function semenImpression(values: {
  volume: number | null;
  conc: number | null;
  totalNumber: number | null;
  pr: number | null;
  totalMotility: number | null;
  morph: number | null;
}): { label: string; ok: boolean; detail: string } {
  if (values.conc === 0) {
    return { label: 'Azoospermia', ok: false, detail: 'No spermatozoa seen in the ejaculate.' };
  }
  const below: string[] = [];
  if (values.volume != null && values.volume < 1.4) below.push('Volume');
  if (values.conc != null && values.conc < 16) below.push('Concentration');
  if (values.totalNumber != null && values.totalNumber < 39) below.push('Total Sperm Number');
  if (values.pr != null && values.pr < 30) below.push('Progressive Motility');
  if (values.totalMotility != null && values.totalMotility < 42) below.push('Total Motility');
  if (values.morph != null && values.morph < 4) below.push('Normal Forms');

  const prefixes: string[] = [];
  if ((values.conc != null && values.conc < 16) || (values.totalNumber != null && values.totalNumber < 39)) prefixes.push('oligo');
  if (values.pr != null && values.pr < 30) prefixes.push('astheno');
  if (values.morph != null && values.morph < 4) prefixes.push('terato');
  const label = prefixes.length
    ? `${prefixes.join('').replace(/^./, (c) => c.toUpperCase())}zoospermia`
    : 'Normozoospermia';
  const detail = below.length
    ? `Parameters below WHO 2021 reference: ${below.join(', ')}.`
    : 'All parameters are within normal limits as per WHO 2021 criteria.';
  return { label, ok: prefixes.length === 0, detail };
}

function gaugePt(frac: number, r: number) {
  const theta = Math.PI - frac * Math.PI;
  return { x: 60 + r * Math.cos(theta), y: 62 - r * Math.sin(theta) };
}

function gaugeSegment(from: number, to: number, r: number) {
  const a = gaugePt(from, r);
  const b = gaugePt(to, r);
  return `M ${a.x.toFixed(2)} ${a.y.toFixed(2)} A ${r} ${r} 0 0 1 ${b.x.toFixed(2)} ${b.y.toFixed(2)}`;
}

/** 5-segment Strict Kruger morphology speedometer matching SMART HsaChartRenderer. */
function SpeedometerGauge({ percent }: { percent: number | null }) {
  const v = percent ?? 0;
  const angleDeg =
    v <= 4
      ? 5 + (Math.max(0, v) / 4) * 139
      : 144 + Math.min(1, (v - 4) / 11) * 31;
  const frac = Math.max(0, Math.min(1, angleDeg / 180));
  const tip = gaugePt(frac, 34);
  const normal = percent != null && percent >= 4;

  return (
    <div className="flex flex-col items-center">
      <svg viewBox="0 0 120 70" className="h-[58px] w-[112px]">
        <path d={gaugeSegment(0.0, 0.18, 44)} stroke="#E74C3C" strokeWidth="11" fill="none" />
        <path d={gaugeSegment(0.18, 0.38, 44)} stroke="#F1948A" strokeWidth="11" fill="none" />
        <path d={gaugeSegment(0.38, 0.6, 44)} stroke="#F8C471" strokeWidth="11" fill="none" />
        <path d={gaugeSegment(0.6, 0.8, 44)} stroke="#F39C12" strokeWidth="11" fill="none" />
        <path d={gaugeSegment(0.8, 1.0, 44)} stroke="#52BE80" strokeWidth="11" fill="none" />
        {percent != null && (
          <>
            <line x1="60" y1="62" x2={tip.x} y2={tip.y} stroke="#1B2631" strokeWidth="2.5" strokeLinecap="round" />
            <circle cx="60" cy="62" r="4" fill="#1B2631" />
          </>
        )}
        <text x="10" y="68" fontSize="6.5" fill="#64748b">0%</text>
        <text x="90" y="19" fontSize="6.5" fontWeight="700" fill="#1F8A4C">4%</text>
        <text x="103" y="68" fontSize="6.5" fill="#64748b">15%+</text>
      </svg>
      <div className="flex items-center gap-1.5">
        <span className="text-[11px] font-black text-slate-900">{percent == null ? '—' : `${percent}%`}</span>
        {percent != null && (
          <span
            className={`rounded px-1.5 py-[1px] text-[7.5px] font-bold text-white ${
              normal ? 'bg-[#1F8A4C]' : 'bg-[#E74C3C]'
            }`}
          >
            {normal ? 'Normal (≥4%)' : 'Abnormal (<4%)'}
          </span>
        )}
      </div>
    </div>
  );
}

function UterusOvariesBlock({ uterus, summary }: { uterus?: ReportRow; summary: IuiSummaryResult }) {
  const measurement = val(uterus, 'IUIUMeasurement');
  return (
    <div className="space-y-1.5">
      <CraftSection no={1} title="Uterus" tone="teal">
        <CraftPairs
          columns={2}
          labelWidth={102}
          items={[
            { label: 'Status & Position', value: summary.uterusFlags },
            { label: 'Endometrial Echo', value: val(uterus, 'IUIUEchoEndo') },
            { label: 'Echopattern', value: summary.echoPattern },
            { label: 'Focal Lesion', value: val(uterus, 'IUIUFocalLesion') || 'Nil' },
            { label: 'Measurement (LxBxT)', value: withUnit(measurement, 'Cms') },
          ]}
        />
      </CraftSection>

      <div className="grid grid-cols-2 gap-1.5">
        <CraftSection no={2} title="Ovaries" tone="blue">
          <CraftPairs
            columns={1}
            labelWidth={76}
            items={[
              { label: 'Size (Lt)', value: withUnit(val(uterus, 'IUIOSizeLt'), 'mm') },
              { label: 'Size (Rt)', value: withUnit(val(uterus, 'IUIOSizeRt'), 'mm') },
              { label: 'Echo Pattern', value: val(uterus, 'IUIOEchoPattern') },
            ]}
          />
        </CraftSection>
        <CraftSection no={3} title="Associated Findings" tone="purple">
          <div className="text-[9px] leading-[12px] text-slate-800">{val(uterus, 'IUIFAF') || 'Nil'}</div>
        </CraftSection>
      </div>
    </div>
  );
}

function FollicularSection({ follicular, remarks }: { follicular: ReportRow[]; remarks: string }) {
  return (
    <CraftSection no={4} title="Follicular Study With Stimulation" tone="navy">
      <CraftTable
        headerClass="bg-[#123E73] text-white"
        headers={[
          'Date',
          'Day',
          'Left Ovary Follicle (mm)',
          'Right Ovary Follicle (mm)',
          'Endometrium (mm)',
          'Cervical Mucus',
          'Remarks',
        ]}
        rows={follicular.map((row) => [
          fieldDate(row, 'IUIFSDate'),
          val(row, 'IUIFSDay'),
          val(row, 'IUIFSLtRd', 'IUIFSLtOveryFollicle'),
          val(row, 'IUIFSRtRd', 'IUIFSRtOveryFollicle'),
          withUnit(val(row, 'IUIFSEndoThickness'), 'mm'),
          val(row, 'IUIFSCXMucus'),
          val(row, 'IUIFSRemark'),
        ])}
      />
      {remarks.trim() !== '' && (
        <p className="mt-1 text-[8.5px] italic text-slate-700">
          <span className="font-semibold not-italic text-slate-900">Remarks:</span> {remarks}
        </p>
      )}
    </CraftSection>
  );
}

function HsaPage({ summary, analysis, uterus, ctx }: { summary: IuiSummaryResult; analysis?: ReportRow; uterus?: ReportRow; ctx: IuiReportContext }) {
  const volume = n(analysis, 'IUIABVol');
  const conc = n(analysis, 'IUIABSperms');
  const totalMot = n(analysis, 'IUIABMotility');
  const pr = n(analysis, 'IUIABProgMotility');
  const g1 = n(analysis, 'IUIABGrade1');
  const g2 = n(analysis, 'IUIABGrade2');
  const g3 = n(analysis, 'IUIABGrade3');
  const g4 = n(analysis, 'IUIABGrade4');
  const morph = n(analysis, 'IUIANMPH1');
  const totalNumber = volume != null && conc != null ? volume * conc : null;
  const tmsc = totalNumber != null && totalMot != null ? (totalNumber * totalMot) / 100 : null;
  const pmsc = totalNumber != null && pr != null ? (totalNumber * pr) / 100 : null;
  const recordedImpression = val(analysis, 'IUIAImpression');
  const calcImpression = semenImpression({ volume, conc, totalNumber, pr, totalMotility: totalMot, morph });
  const hasCustomImpression =
    recordedImpression !== '' &&
    recordedImpression.toUpperCase() !== 'NIL' &&
    recordedImpression !== '-';
  const impressionLabel = hasCustomImpression ? recordedImpression : calcImpression.label;
  const impressionOk = hasCustomImpression
    ? recordedImpression.toUpperCase().includes('NORMO')
    : calcImpression.ok;

  const source = val(analysis, 'SpermName') || 'Husband';
  const donor = source.toLowerCase().includes('donor');
  const analysisDate = val(analysis, 'iuivdate', 'IUIVDate') || val(analysis, 'IUIADate');

  const abnormalRaw = n(analysis, 'IUIAAbnormalForms');
  const abnormal = abnormalRaw != null && abnormalRaw > 0 ? abnormalRaw : morph != null ? Math.max(0, +(100 - morph).toFixed(2)) : null;
  const heads = n(analysis, 'IUIAAbnormalHeads') ?? 0;
  const midpieces = n(analysis, 'IUIAAbnormalMidpieces') ?? 0;
  const tails = n(analysis, 'IUIAAbnormalTails') ?? 0;
  const cytoplasm = n(analysis, 'IUIAExcessCytoplasm') ?? 0;

  const progressiveSum = [g1, g2, g3].every((value) => value == null) ? pr : (g1 ?? 0) + (g2 ?? 0) + (g3 ?? 0);
  const nonProg = g4 ?? (totalMot != null && progressiveSum != null ? Math.max(0, +(totalMot - progressiveSum).toFixed(1)) : null);
  const immotile = totalMot != null ? Math.max(0, +(100 - totalMot).toFixed(1)) : null;
  const husbandAge = val(uterus, 'PatHusbAge', 'HusbAge', 'patHusbAge');
  const imgUrl = val(analysis, 'MicroscopicImageUrl') || '/images/hsa/default_semen_micrograph.png';

  return (
    <CraftPage>
      <div className="summary-sheet-page flex flex-1 flex-col">
        <CraftHeader
          title="HUSBAND SEMEN ANALYSIS REPORT"
          subtitle="(Analysis Performed as per WHO 2021 Criteria)"
          reportNo={summary.iuiId}
          reportedOn={prettyDateTime(analysisDate || new Date())}
        />

        <div className="mt-1 space-y-1">
          <div className="grid grid-cols-2 gap-1.5">
            <CraftSection no={1} title="Patient Information" tone="navy">
              <CraftPairs
                columns={1}
                labelWidth={102}
                items={[
                  { label: 'Patient Name', value: val(uterus, 'PatFullName', 'PatName') || ctx.patientName },
                  { label: 'Partner Name', value: val(uterus, 'PatHusbName') || ctx.partner },
                  { label: 'Patient ID (Smart ID)', value: val(uterus, 'PatID', 'PatRefNo') || ctx.uhid },
                  { label: 'Husband Age', value: husbandAge ? `${husbandAge} Years` : ctx.age ? `${ctx.age} Years` : '' },
                  { label: 'Referring Doctor', value: val(uterus, 'RefDoctor') },
                  { label: 'Indication', value: val(analysis, 'IUIIndicationName', 'IndicationName') || 'HSA' },
                  { label: 'Abstinence', value: withUnit(val(analysis, 'IUIAAbstinence'), 'Days') },
                ]}
              />
            </CraftSection>
            <CraftSection no={2} title="Sample Information" tone="blue">
              <CraftPairs
                columns={1}
                labelWidth={98}
                items={[
                  { label: 'Sample Type', value: source },
                  {
                    label: 'Sample Source',
                    value: donor ? '○ Self Sample     ● Donor Sample (ART Bank)' : '● Self Sample     ○ Donor Sample (ART Bank)',
                  },
                  { label: 'Collection Date', value: fieldDate(analysis, 'IUIADate') },
                  { label: 'Collection Problem', value: val(analysis, 'CollProbName') || 'No' },
                  { label: 'Contamination', value: val(analysis, 'IUIAContaminationName') || 'No' },
                  { label: 'Lab Operator', value: val(analysis, 'LabOptName') },
                  { label: 'Method', value: val(analysis, 'MtdName') },
                ]}
              />
            </CraftSection>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            <CraftSection no={3} title="Sample Characteristics" tone="teal">
              <table className="w-full">
                <CraftWhoHead />
                <tbody>
                  <CraftWhoRow parameter="Appearance" result={val(analysis, 'AppName')} reference="–" ok={null} />
                  <CraftWhoRow parameter="Colour" result={val(analysis, 'ColName')} reference="–" ok={null} />
                  <CraftWhoRow parameter="Volume" result={withUnit(val(analysis, 'IUIABVol'), 'ml')} reference="≥ 1.4 ml" ok={whoOk(volume, 1.4)} />
                  <CraftWhoRow parameter="Viscosity" result={val(analysis, 'ViscoName')} reference="Normal" ok={null} />
                  <CraftWhoRow parameter="Liquefaction" result={val(analysis, 'LiqName')} reference="Complete" ok={null} />
                  <CraftWhoRow parameter="Liq. Time" result={withUnit(val(analysis, 'IUIATimeOfLiq'), 'Min')} reference="≤ 60 Min" ok={whoOk(n(analysis, 'IUIATimeOfLiq'), undefined, 60)} />
                  <CraftWhoRow parameter="pH" result={val(analysis, 'IUIApH')} reference="≥ 7.2" ok={whoOk(n(analysis, 'IUIApH'), 7.2)} />
                  <CraftWhoRow parameter="Fructose" result={val(analysis, 'FrucName')} reference="Positive" ok={null} />
                  <CraftWhoRow parameter="Agglutination" result={val(analysis, 'IUIAAgglut')} reference="–" ok={null} />
                  <CraftWhoRow parameter="Antibodies" result={val(analysis, 'IUIAAntibodies')} reference="–" ok={null} />
                  <CraftWhoRow parameter="Velocity" result={withUnit(val(analysis, 'IUIAVelocity'), 'µm/s')} reference="–" ok={null} />
                  <CraftWhoRow parameter="Linearity" result={val(analysis, 'LinName')} reference="–" ok={null} />
                </tbody>
              </table>
            </CraftSection>

            <CraftSection no={4} title="Sperm Conc. & Motility" tone="green">
              <table className="w-full">
                <CraftWhoHead />
                <tbody>
                  <CraftWhoRow parameter="Concentration" result={withUnit(val(analysis, 'IUIABSperms'), 'M/ml')} reference="≥ 16 M/ml" ok={whoOk(conc, 16)} />
                  <CraftWhoRow parameter="Total Sperm No." result={withUnit(fixed(totalNumber, 1), 'M')} reference="≥ 39 M" ok={whoOk(totalNumber, 39)} />
                  <CraftWhoRow parameter="Total Motility" result={withUnit(fixed(totalMot), '%')} reference="≥ 42 %" ok={whoOk(totalMot, 42)} />
                  <CraftWhoRow parameter="Prog. Motility" result={withUnit(fixed(pr), '%')} reference="≥ 30 %" ok={whoOk(pr, 30)} />
                  <CraftWhoRow parameter="Grade I (Rapid)" result={withUnit(fixed(g1), '%')} reference="–" ok={null} />
                  <CraftWhoRow parameter="Grade II (Slow)" result={withUnit(fixed(g2), '%')} reference="–" ok={null} />
                  <CraftWhoRow parameter="Grade III (Slug.)" result={withUnit(fixed(g3), '%')} reference="–" ok={null} />
                  <CraftWhoRow parameter="Grade IV (NP)" result={withUnit(fixed(g4), '%')} reference="–" ok={null} />
                  <CraftWhoRow parameter="Immotile" result={withUnit(fixed(immotile), '%')} reference="–" ok={null} />
                  <CraftWhoRow parameter="TMSC" result={withUnit(fixed(tmsc, 1), 'M')} reference="–" ok={null} />
                  <CraftWhoRow parameter="PMSC" result={withUnit(fixed(pmsc, 1), 'M')} reference="–" ok={null} />
                  <CraftWhoRow parameter="Trial Swim-Up" result={val(analysis, 'IUIABRecovery')} reference="–" ok={null} />
                </tbody>
              </table>
            </CraftSection>

            <CraftSection no={5} title="Morphology (Strict Kruger)" tone="purple">
              <table className="w-full">
                <CraftWhoHead />
                <tbody>
                  <CraftWhoRow parameter="Normal Forms" result={withUnit(morphologyText(analysis), '%')} reference="≥ 4 %" ok={whoOk(morph, 4)} />
                  <CraftWhoRow parameter="Abnormal Forms (X)" result={withUnit(fixed(abnormal), '%')} reference="–" ok={null} />
                  <CraftWhoRow parameter="Abnormal Heads (C)" result={withUnit(val(analysis, 'IUIAAbnormalHeads'), '%')} reference="–" ok={null} />
                  <CraftWhoRow parameter="Abnormal Midpieces (P)" result={withUnit(val(analysis, 'IUIAAbnormalMidpieces'), '%')} reference="–" ok={null} />
                  <CraftWhoRow parameter="Abnormal Tails (Q)" result={withUnit(val(analysis, 'IUIAAbnormalTails'), '%')} reference="–" ok={null} />
                  <CraftWhoRow parameter="Excess Cytoplasm" result={withUnit(val(analysis, 'IUIAExcessCytoplasm'), '%')} reference="–" ok={null} />
                  <CraftWhoRow parameter="TZI" result={val(analysis, 'IUIATZI')} reference="–" ok={null} />
                </tbody>
              </table>
            </CraftSection>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            <CraftSection no={6} title="Microscopy" tone="navy">
              <table className="w-full">
                <CraftWhoHead />
                <tbody>
                  <CraftWhoRow parameter="WBC" result={withUnit(val(analysis, 'IUIABWBC'), '/ HPF')} reference="< 1 M/ml" ok={null} />
                  <CraftWhoRow parameter="RBC" result={withUnit(val(analysis, 'IUIABRBC'), '/ HPF')} reference="–" ok={null} />
                  <CraftWhoRow parameter="Epithelial Cells" result={withUnit(val(analysis, 'IUIABECell'), '/ HPF')} reference="–" ok={null} />
                  <CraftWhoRow parameter="Round Cells" result={withUnit(val(analysis, 'IUIABRCell'), '/ HPF')} reference="–" ok={null} />
                </tbody>
              </table>
            </CraftSection>
            <CraftSection no={7} title="Motility Summary" tone="green">
              <table className="w-full">
                <thead>
                  <tr className="bg-[#1A56A8] text-[8px] font-bold uppercase text-white">
                    <th className="px-1 py-0.5 text-left">Motility</th>
                    <th className="px-1 py-0.5 text-left">Result</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-t border-slate-100 text-[9px]">
                    <td className="px-1 py-0.5 font-semibold">Progressive (I + II + III)</td>
                    <td className="px-1 py-0.5 font-bold">{dash(withUnit(fixed(progressiveSum), '%'))}</td>
                  </tr>
                  <tr className="border-t border-slate-100 text-[9px]">
                    <td className="px-1 py-0.5 font-semibold">Non Progressive (IV)</td>
                    <td className="px-1 py-0.5 font-bold">{dash(withUnit(fixed(nonProg), '%'))}</td>
                  </tr>
                  <tr className="border-t border-slate-100 text-[9px]">
                    <td className="px-1 py-0.5 font-semibold">Immotile</td>
                    <td className="px-1 py-0.5 font-bold">{dash(withUnit(fixed(immotile), '%'))}</td>
                  </tr>
                </tbody>
              </table>
            </CraftSection>
            <CraftSection no={8} title="WHO 2021 Reference Values" tone="sky">
              <div className="grid grid-cols-2 gap-x-2 text-[8.5px] leading-[11px] text-slate-700">
                <div>Volume: <strong className="text-slate-900">≥ 1.4 ml</strong></div>
                <div>Conc: <strong className="text-slate-900">≥ 16 M/ml</strong></div>
                <div>Total No.: <strong className="text-slate-900">≥ 39 M</strong></div>
                <div>Total Mot: <strong className="text-slate-900">≥ 42 %</strong></div>
                <div>Prog Mot: <strong className="text-slate-900">≥ 30 %</strong></div>
                <div>Vitality: <strong className="text-slate-900">≥ 54 %</strong></div>
                <div>Normal Forms: <strong className="text-slate-900">≥ 4 %</strong></div>
                <div>pH: <strong className="text-slate-900">≥ 7.2</strong></div>
              </div>
              <div className="mt-0.5 text-[7.5px] italic text-slate-500">Ref: WHO Laboratory Manual, 6th Ed. (2021)</div>
            </CraftSection>
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            <CraftSection title="Microscopic Image" tone="navy">
              <div className="flex flex-col items-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={imgUrl}
                  alt="Semen micrograph"
                  className="h-[66px] w-full rounded border border-slate-200 object-cover"
                />
                <span className="mt-0.5 text-[7.5px] text-slate-500">Image captured at 400x magnification</span>
              </div>
            </CraftSection>
            <CraftSection title="Motility Breakdown" tone="green">
              <CraftDonut
                center={totalMot != null ? `${fixed(totalMot, 0)}%` : '—'}
                caption="Motile"
                segments={[
                  { label: 'Gr I', value: g1 ?? 0, color: '#2ECC71' },
                  { label: 'Gr II', value: g2 ?? 0, color: '#58D68D' },
                  { label: 'Gr III', value: g3 ?? 0, color: '#F1C40F' },
                  { label: 'Gr IV', value: g4 ?? 0, color: '#E67E22' },
                  { label: 'Immot', value: immotile ?? 0, color: '#E74C3C' },
                ]}
              />
              <div className="mt-0.5 rounded bg-emerald-50 px-1 py-[1px] text-center text-[7.5px] font-bold text-emerald-800">
                Prog: {fixed(progressiveSum, 0) || '0'}% | NP: {fixed(nonProg, 0) || '0'}%
              </div>
            </CraftSection>
            <CraftSection title="Strict Kruger Morphology" tone="purple">
              <SpeedometerGauge percent={morph} />
            </CraftSection>
            <CraftSection title="Defects Breakdown" tone="orange">
              <CraftDonut
                center={abnormal != null ? `${fixed(abnormal, 0)}%` : '—'}
                caption="Abnormal"
                segments={[
                  { label: 'Heads', value: heads, color: '#8E44AD' },
                  { label: 'Midpc', value: midpieces, color: '#3498DB' },
                  { label: 'Tails', value: tails, color: '#1ABC9C' },
                  { label: 'Cytopl', value: cytoplasm, color: '#F39C12' },
                ]}
              />
            </CraftSection>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <div className={`rounded-md border px-2.5 py-1 ${impressionOk ? 'border-emerald-300 bg-emerald-50' : 'border-amber-300 bg-amber-50'}`}>
              <div className="text-[8px] font-bold uppercase text-slate-500">Impression</div>
              <div className={`text-[12px] font-black leading-tight ${impressionOk ? 'text-[#1F8A4C]' : 'text-amber-700'}`}>{impressionLabel}</div>
              <p className="text-[8.5px] leading-[11px] text-slate-700">{calcImpression.detail}</p>
            </div>
            <CraftSection title="Doctor Remarks" tone="navy">
              <ReportNote html={val(uterus, 'Remarks', 'IUIOAdvice') || val(analysis, 'IUIARemarks')} fallback="Semen parameters are reported as per WHO 2021 criteria." />
            </CraftSection>
          </div>
        </div>

        <div className="mt-auto grid grid-cols-[3fr_1.3fr] gap-1.5 pt-1.5">
          <CraftSignatures
            boxes={[
              { title: 'Lab Operator', name: val(analysis, 'LabOptName') },
              { title: 'Reviewed By', name: '' },
              { title: 'Approved By', name: val(uterus, 'RefDoctor') },
            ]}
          />
          <div className="rounded border border-slate-200 px-2 py-1 text-[8px] leading-[11px] text-slate-600">
            <div className="font-bold text-[#123E73]">This is a system generated report. Signature not required.</div>
            <div>• Results relate only to the sample provided.</div>
            <div>• Not for medico-legal purpose.</div>
            <div>• Please correlate clinically.</div>
          </div>
        </div>
      </div>
    </CraftPage>
  );
}

function SqaPage({ summary, analysis, uterus, ctx }: { summary: IuiSummaryResult; analysis?: ReportRow; uterus?: ReportRow; ctx: IuiReportContext }) {
  const volume = n(analysis, 'IUIABVol');
  const conc = n(analysis, 'IUIABSperms');
  const totalMot = n(analysis, 'IUIABMotility');
  const pr = n(analysis, 'IUIABProgMotility');
  const g1 = n(analysis, 'IUIABGrade1');
  const g2 = n(analysis, 'IUIABGrade2');
  const g3 = n(analysis, 'IUIABGrade3');
  const g4 = n(analysis, 'IUIABGrade4');
  const morph = n(analysis, 'IUIANMPH1');
  const totalNumber = volume != null && conc != null ? volume * conc : null;
  const tmsc = totalNumber != null && totalMot != null ? (totalNumber * totalMot) / 100 : null;
  const pmsc = totalNumber != null && pr != null ? (totalNumber * pr) / 100 : null;
  const recordedImpression = val(analysis, 'IUIAImpression');
  const calcImpression = semenImpression({ volume, conc, totalNumber, pr, totalMotility: totalMot, morph });
  const hasCustomImpression =
    recordedImpression !== '' &&
    recordedImpression.toUpperCase() !== 'NIL' &&
    recordedImpression !== '-';
  const impressionLabel = hasCustomImpression ? recordedImpression : calcImpression.label;
  const impressionOk = hasCustomImpression ? recordedImpression.toUpperCase().includes('NORMO') : calcImpression.ok;

  const source = val(analysis, 'SpermName') || 'Husband';
  const donor = source.toLowerCase().includes('donor');
  const analysisDate = val(analysis, 'iuivdate', 'IUIVDate') || val(analysis, 'IUIADate');
  const abnormalRaw = n(analysis, 'IUIAAbnormalForms');
  const abnormal = abnormalRaw != null && abnormalRaw > 0 ? abnormalRaw : morph != null ? Math.max(0, +(100 - morph).toFixed(2)) : null;
  const progressiveSum = [g1, g2, g3].every((value) => value == null) ? pr : (g1 ?? 0) + (g2 ?? 0) + (g3 ?? 0);
  const nonProg = g4 ?? (totalMot != null && progressiveSum != null ? Math.max(0, +(totalMot - progressiveSum).toFixed(1)) : null);
  const immotile = totalMot != null ? Math.max(0, +(100 - totalMot).toFixed(1)) : null;
  const husbandAge = val(uterus, 'PatHusbAge', 'HusbAge', 'patHusbAge');
  const img1 = val(analysis, 'MicroscopicImageUrl') || '/images/hsa/default_semen_micrograph.png';
  const img24 = val(analysis, 'MicroscopicImage24Url') || '/images/hsa/default_semen_micrograph.png';
  const img48 = val(analysis, 'MicroscopicImage48Url') || '/images/hsa/default_semen_micrograph.png';

  return (
    <CraftPage>
      <div className="summary-sheet-page flex flex-1 flex-col">
        <CraftHeader
          title="SEMEN QUALITATIVE ANALYSIS REPORT"
          subtitle="(Analysis Performed as per WHO 2021 Criteria)"
          reportNo={summary.iuiId}
          reportedOn={prettyDateTime(analysisDate || new Date())}
        />

        <div className="mt-1 space-y-1">
          <div className="grid grid-cols-2 gap-1.5">
            <CraftSection no={1} title="Patient Information" tone="navy">
              <CraftPairs
                columns={1}
                labelWidth={102}
                items={[
                  { label: 'Patient Name', value: val(uterus, 'PatFullName', 'PatName') || ctx.patientName },
                  { label: 'Partner Name', value: val(uterus, 'PatHusbName') || ctx.partner },
                  { label: 'Patient ID (Smart ID)', value: val(uterus, 'PatID', 'PatRefNo') || ctx.uhid },
                  { label: 'Husband Age', value: husbandAge ? `${husbandAge} Years` : ctx.age ? `${ctx.age} Years` : '' },
                  { label: 'Referring Doctor', value: val(uterus, 'RefDoctor') },
                  { label: 'Indication', value: val(analysis, 'IUIIndicationName', 'IndicationName') || 'SQA' },
                  { label: 'Abstinence', value: withUnit(val(analysis, 'IUIAAbstinence'), 'Days') },
                ]}
              />
            </CraftSection>
            <CraftSection no={2} title="Sample Information" tone="blue">
              <CraftPairs
                columns={1}
                labelWidth={98}
                items={[
                  { label: 'Sample Type', value: source },
                  {
                    label: 'Sample Source',
                    value: donor ? '○ Self Sample     ● Donor Sample (ART Bank)' : '● Self Sample     ○ Donor Sample (ART Bank)',
                  },
                  { label: 'Collection Date', value: fieldDate(analysis, 'IUIADate') },
                  { label: 'Collection Problem', value: val(analysis, 'CollProbName') || 'No' },
                  { label: 'Contamination', value: val(analysis, 'IUIAContaminationName') || 'No' },
                  { label: 'Lab Operator', value: val(analysis, 'LabOptName') },
                  { label: 'Method', value: val(analysis, 'MtdName') },
                ]}
              />
            </CraftSection>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            <CraftSection no={3} title="Sample Characteristics" tone="teal">
              <table className="w-full">
                <CraftWhoHead />
                <tbody>
                  <CraftWhoRow parameter="Appearance" result={val(analysis, 'AppName')} reference="–" ok={null} />
                  <CraftWhoRow parameter="Colour" result={val(analysis, 'ColName')} reference="–" ok={null} />
                  <CraftWhoRow parameter="Volume" result={withUnit(val(analysis, 'IUIABVol'), 'ml')} reference="≥ 1.4 ml" ok={whoOk(volume, 1.4)} />
                  <CraftWhoRow parameter="Viscosity" result={val(analysis, 'ViscoName')} reference="Normal" ok={null} />
                  <CraftWhoRow parameter="Liquefaction" result={val(analysis, 'LiqName')} reference="Complete" ok={null} />
                  <CraftWhoRow parameter="Liq. Time" result={withUnit(val(analysis, 'IUIATimeOfLiq'), 'Min')} reference="≤ 60 Min" ok={whoOk(n(analysis, 'IUIATimeOfLiq'), undefined, 60)} />
                  <CraftWhoRow parameter="pH" result={val(analysis, 'IUIApH')} reference="≥ 7.2" ok={whoOk(n(analysis, 'IUIApH'), 7.2)} />
                  <CraftWhoRow parameter="Fructose" result={val(analysis, 'FrucName')} reference="Positive" ok={null} />
                  <CraftWhoRow parameter="Agglutination" result={val(analysis, 'IUIAAgglut')} reference="–" ok={null} />
                  <CraftWhoRow parameter="Antibodies" result={val(analysis, 'IUIAAntibodies')} reference="–" ok={null} />
                  <CraftWhoRow parameter="Velocity" result={withUnit(val(analysis, 'IUIAVelocity'), 'µm/s')} reference="–" ok={null} />
                  <CraftWhoRow parameter="Linearity" result={val(analysis, 'LinName')} reference="–" ok={null} />
                </tbody>
              </table>
            </CraftSection>

            <CraftSection no={4} title="Sperm Conc. & Motility" tone="green">
              <table className="w-full">
                <CraftWhoHead />
                <tbody>
                  <CraftWhoRow parameter="Concentration" result={withUnit(val(analysis, 'IUIABSperms'), 'M/ml')} reference="≥ 16 M/ml" ok={whoOk(conc, 16)} />
                  <CraftWhoRow parameter="Total Sperm No." result={withUnit(fixed(totalNumber, 1), 'M')} reference="≥ 39 M" ok={whoOk(totalNumber, 39)} />
                  <CraftWhoRow parameter="Total Motility" result={withUnit(fixed(totalMot), '%')} reference="≥ 42 %" ok={whoOk(totalMot, 42)} />
                  <CraftWhoRow parameter="Prog. Motility" result={withUnit(fixed(pr), '%')} reference="≥ 30 %" ok={whoOk(pr, 30)} />
                  <CraftWhoRow parameter="Grade I (Rapid)" result={withUnit(fixed(g1), '%')} reference="–" ok={null} />
                  <CraftWhoRow parameter="Grade II (Slow)" result={withUnit(fixed(g2), '%')} reference="–" ok={null} />
                  <CraftWhoRow parameter="Grade III (Slug.)" result={withUnit(fixed(g3), '%')} reference="–" ok={null} />
                  <CraftWhoRow parameter="Grade IV (NP)" result={withUnit(fixed(g4), '%')} reference="–" ok={null} />
                  <CraftWhoRow parameter="Immotile" result={withUnit(fixed(immotile), '%')} reference="–" ok={null} />
                  <CraftWhoRow parameter="TMSC" result={withUnit(fixed(tmsc, 1), 'M')} reference="–" ok={null} />
                  <CraftWhoRow parameter="PMSC" result={withUnit(fixed(pmsc, 1), 'M')} reference="–" ok={null} />
                  <CraftWhoRow parameter="Trial Swim-Up" result={val(analysis, 'IUIABRecovery')} reference="–" ok={null} />
                </tbody>
              </table>
            </CraftSection>

            <CraftSection no={5} title="Morphology (Strict Kruger)" tone="purple">
              <table className="w-full">
                <CraftWhoHead />
                <tbody>
                  <CraftWhoRow parameter="Normal Forms" result={withUnit(morphologyText(analysis), '%')} reference="≥ 4 %" ok={whoOk(morph, 4)} />
                  <CraftWhoRow parameter="Abnormal Forms (X)" result={withUnit(fixed(abnormal), '%')} reference="–" ok={null} />
                  <CraftWhoRow parameter="Abnormal Heads (C)" result={withUnit(val(analysis, 'IUIAAbnormalHeads'), '%')} reference="–" ok={null} />
                  <CraftWhoRow parameter="Abnormal Midpieces (P)" result={withUnit(val(analysis, 'IUIAAbnormalMidpieces'), '%')} reference="–" ok={null} />
                  <CraftWhoRow parameter="Abnormal Tails (Q)" result={withUnit(val(analysis, 'IUIAAbnormalTails'), '%')} reference="–" ok={null} />
                  <CraftWhoRow parameter="Excess Cytoplasm" result={withUnit(val(analysis, 'IUIAExcessCytoplasm'), '%')} reference="–" ok={null} />
                  <CraftWhoRow parameter="TZI" result={val(analysis, 'IUIATZI')} reference="–" ok={null} />
                </tbody>
              </table>
            </CraftSection>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            <CraftSection no={6} title="Microscopy" tone="navy">
              <table className="w-full">
                <CraftWhoHead />
                <tbody>
                  <CraftWhoRow parameter="WBC" result={withUnit(val(analysis, 'IUIABWBC'), '/ HPF')} reference="< 1 M/ml" ok={null} />
                  <CraftWhoRow parameter="RBC" result={withUnit(val(analysis, 'IUIABRBC'), '/ HPF')} reference="–" ok={null} />
                  <CraftWhoRow parameter="Epithelial Cells" result={withUnit(val(analysis, 'IUIABECell'), '/ HPF')} reference="–" ok={null} />
                  <CraftWhoRow parameter="Round Cells" result={withUnit(val(analysis, 'IUIABRCell'), '/ HPF')} reference="–" ok={null} />
                </tbody>
              </table>
            </CraftSection>
            <CraftSection no={7} title="Motility Summary" tone="green">
              <table className="w-full">
                <thead>
                  <tr className="bg-[#1A56A8] text-[8px] font-bold uppercase text-white">
                    <th className="px-1 py-0.5 text-left">Motility</th>
                    <th className="px-1 py-0.5 text-left">Result</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-t border-slate-100 text-[9px]">
                    <td className="px-1 py-0.5 font-semibold">Progressive (I + II + III)</td>
                    <td className="px-1 py-0.5 font-bold">{dash(withUnit(fixed(progressiveSum), '%'))}</td>
                  </tr>
                  <tr className="border-t border-slate-100 text-[9px]">
                    <td className="px-1 py-0.5 font-semibold">Non Progressive (IV)</td>
                    <td className="px-1 py-0.5 font-bold">{dash(withUnit(fixed(nonProg), '%'))}</td>
                  </tr>
                  <tr className="border-t border-slate-100 text-[9px]">
                    <td className="px-1 py-0.5 font-semibold">Immotile</td>
                    <td className="px-1 py-0.5 font-bold">{dash(withUnit(fixed(immotile), '%'))}</td>
                  </tr>
                </tbody>
              </table>
            </CraftSection>
            <CraftSection title="Survival Study" tone="sky">
              <table className="w-full">
                <thead>
                  <tr className="bg-[#1A56A8] text-[8px] font-bold uppercase text-white">
                    <th className="px-1 py-0.5 text-left">Interval</th>
                    <th className="px-1 py-0.5 text-left">Motility (%)</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-t border-slate-100 text-[9px]">
                    <td className="px-1 py-0.5 font-semibold">After 24 hours</td>
                    <td className="px-1 py-0.5 font-bold">{dash(withUnit(val(analysis, 'IUIAAS24Hr'), '%'))}</td>
                  </tr>
                  <tr className="border-t border-slate-100 text-[9px]">
                    <td className="px-1 py-0.5 font-semibold">After 48 hours</td>
                    <td className="px-1 py-0.5 font-bold">{dash(withUnit(val(analysis, 'IUIAAS12Hr'), '%'))}</td>
                  </tr>
                </tbody>
              </table>
            </CraftSection>
          </div>

          <CraftSection title="Microscopic Images (Survival Assessment)" tone="navy">
            <div className="grid grid-cols-3 gap-2">
              {[
                { label: '1. Preliminary', src: img1 },
                { label: '2. After 24 Hrs', src: img24 },
                { label: '3. After 48 Hrs', src: img48 },
              ].map((item) => (
                <div key={item.label} className="text-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={item.src}
                    alt={item.label}
                    className="h-[62px] w-full rounded border border-slate-200 object-cover"
                  />
                  <div className="mt-0.5 text-[8px] font-bold text-slate-700">{item.label}</div>
                </div>
              ))}
            </div>
          </CraftSection>

          <CraftSection no={8} title="WHO 2021 Reference Values (Lower Reference Limits)" tone="sky">
            <div className="grid grid-cols-4 gap-x-2 text-[8.5px] leading-[11px] text-slate-700">
              <div>Volume: <strong className="text-slate-900">≥ 1.4 ml</strong></div>
              <div>Conc: <strong className="text-slate-900">≥ 16 M/ml</strong></div>
              <div>Total No.: <strong className="text-slate-900">≥ 39 M</strong></div>
              <div>Total Mot: <strong className="text-slate-900">≥ 42 %</strong></div>
              <div>Prog Mot: <strong className="text-slate-900">≥ 30 %</strong></div>
              <div>Vitality: <strong className="text-slate-900">≥ 54 %</strong></div>
              <div>Normal Forms: <strong className="text-slate-900">≥ 4 %</strong></div>
              <div>pH: <strong className="text-slate-900">≥ 7.2</strong></div>
            </div>
          </CraftSection>

          <div className="grid grid-cols-2 gap-1.5">
            <div className={`rounded-md border px-2.5 py-1 ${impressionOk ? 'border-emerald-300 bg-emerald-50' : 'border-amber-300 bg-amber-50'}`}>
              <div className="text-[8px] font-bold uppercase text-slate-500">Impression</div>
              <div className={`text-[12px] font-black leading-tight ${impressionOk ? 'text-[#1F8A4C]' : 'text-amber-700'}`}>{impressionLabel}</div>
              <p className="text-[8.5px] leading-[11px] text-slate-700">{calcImpression.detail}</p>
            </div>
            <CraftSection title="Doctor Remarks" tone="navy">
              <ReportNote html={val(uterus, 'Remarks', 'IUIOAdvice') || val(analysis, 'IUIARemarks')} fallback="Semen parameters are reported as per WHO 2021 criteria." />
            </CraftSection>
          </div>
        </div>

        <div className="mt-auto grid grid-cols-[3fr_1.3fr] gap-1.5 pt-1.5">
          <CraftSignatures
            boxes={[
              { title: 'Lab Operator', name: val(analysis, 'LabOptName') },
              { title: 'Reviewed By', name: '' },
              { title: 'Approved By', name: val(uterus, 'RefDoctor') },
            ]}
          />
          <div className="rounded border border-slate-200 px-2 py-1 text-[8px] leading-[11px] text-slate-600">
            <div className="font-bold text-[#123E73]">This is a system generated report. Signature not required.</div>
            <div>• Results relate only to the sample provided.</div>
            <div>• Not for medico-legal purpose.</div>
            <div>• Please correlate clinically.</div>
          </div>
        </div>
      </div>
    </CraftPage>
  );
}

function TicPage({
  summary,
  analysis,
  uterus,
  follicular,
  ctx,
}: {
  summary: IuiSummaryResult;
  analysis?: ReportRow;
  uterus?: ReportRow;
  follicular: ReportRow[];
  ctx: IuiReportContext;
}) {
  const cycleDate = fieldDate(uterus, 'IUIUODateOfCreation') || fieldDate(analysis, 'IUIADate');
  return (
    <CraftPage>
      <div className="summary-sheet-page flex flex-1 flex-col">
        <CraftHeader
          title="INTRAUTERINE INSEMINATION (IUI)"
          subtitle="IUI & TIMED INTERCOURSE SUMMARY REPORT"
          reportNo={summary.iuiId}
          reportedOn={prettyDateTime(new Date())}
        />

        <div className="mt-1.5 space-y-1.5">
          <CraftSection title="Patient & Cycle Details" tone="navy">
            <div className="grid grid-cols-2 gap-3">
              <CraftPairs
                columns={1}
                labelWidth={92}
                items={[
                  { label: 'Patient Name', value: val(uterus, 'PatFullName', 'PatName') || ctx.patientName },
                  { label: 'UHID', value: val(uterus, 'PatRefNo', 'PatID') || ctx.uhid },
                  { label: 'Partner Name', value: val(uterus, 'PatHusbName') || ctx.partner },
                  { label: 'LMP', value: fieldDate(uterus, 'IUISLMP') },
                  { label: 'Consultant', value: val(uterus, 'RefDoctor') },
                ]}
              />
              <CraftPairs
                columns={1}
                labelWidth={96}
                items={[
                  { label: 'Cycle No.', value: val(uterus, 'IUIIDOff') || '1' },
                  { label: 'Date', value: cycleDate },
                  { label: 'Indication', value: val(analysis, 'IUIIndicationName', 'IndicationName') || summary.indication },
                  { label: 'Sample Source', value: val(analysis, 'SpermName') },
                  { label: 'Method Used', value: val(analysis, 'MtdName') },
                  { label: 'Abstinence', value: withUnit(val(analysis, 'IUIAAbstinence'), 'Days') },
                ]}
              />
            </div>
          </CraftSection>

          <UterusOvariesBlock uterus={uterus} summary={summary} />

          <FollicularSection follicular={follicular} remarks={val(uterus, 'Remarks', 'IUIOAdvice')} />

          <CraftSection no={5} title="Treatment Advised" tone="green">
            <ReportNote html={val(uterus, 'IUIOPostTreat')} fallback="Continue advised clinical follow-up." />
          </CraftSection>
        </div>

        <CraftFooter
          preparedBy={val(analysis, 'LabOptName')}
          verifiedBy=""
          consultant={val(uterus, 'RefDoctor')}
          date={cycleDate}
        />
      </div>
    </CraftPage>
  );
}

function IuiPage({
  summary,
  analysis,
  uterus,
  follicular,
  ctx,
  pageNo,
  pageCount,
}: {
  summary: IuiSummaryResult;
  analysis?: ReportRow;
  uterus?: ReportRow;
  follicular: ReportRow[];
  ctx: IuiReportContext;
  pageNo: number;
  pageCount: number;
}) {
  const beforeVol = n(analysis, 'IUIABVol');
  const beforeConc = n(analysis, 'IUIABSperms');
  const afterVol = n(analysis, 'IUIAAVol');
  const afterConc = n(analysis, 'IUIAASperms');
  const afterMot = n(analysis, 'IUIAAMotility');
  const beforeCount = beforeVol != null && beforeConc != null ? beforeVol * beforeConc : null;
  const afterCount = afterVol != null && afterConc != null ? afterVol * afterConc : null;
  const tmsc = afterCount != null && afterMot != null ? afterCount * (afterMot / 100) : null;
  const recordedSuitable = val(analysis, 'IUIAFinalSuitable').trim().toUpperCase();
  const suitable = recordedSuitable === 'YES' ? true : recordedSuitable === 'NO' ? false : tmsc != null && tmsc >= 1;
  const iuiDate = fieldDate(analysis, 'IUIADate') || fieldDate(uterus, 'IUIUODateOfCreation');
  const morph = morphologyText(analysis);
  const isThaw = summary.indication.toUpperCase().includes('THAW');
  const isDouble = pageCount > 1;
  const doubleLabel = pageNo === 1 ? 'IUI-A / 1st' : 'IUI-B / 2nd';
  const spermName = val(analysis, 'SpermName');
  const headerTitle = buildIuiMainTitle(summary.indication, spermName, isDouble);

  const headerSubtitle = isDouble
    ? `${isThaw ? 'THAW SPERM PREPARATION REPORT' : 'SPERM PREPARATION REPORT'} (${doubleLabel})`
    : isThaw
      ? 'THAW SPERM PREPARATION REPORT'
      : 'SPERM PREPARATION REPORT';

  return (
    <CraftPage pageNo={pageNo} pageCount={pageCount}>
      <div className="summary-sheet-page flex flex-1 flex-col">
        <CraftHeader
          title={headerTitle}
          subtitle={headerSubtitle}
          reportNo={summary.iuiId}
          reportedOn={prettyDateTime(new Date())}
        />

        <div className="mt-1 space-y-1">
          <CraftSection title="Patient & Cycle Details" tone="navy">
            <div className="grid grid-cols-2 gap-3">
              <CraftPairs
                columns={1}
                labelWidth={84}
                items={[
                  { label: 'Patient Name', value: val(uterus, 'PatFullName', 'PatName') || ctx.patientName },
                  { label: 'UHID', value: val(uterus, 'PatRefNo', 'PatID') || ctx.uhid },
                  { label: 'Partner Name', value: val(uterus, 'PatHusbName') || ctx.partner },
                  { label: 'LMP', value: fieldDate(uterus, 'IUISLMP') },
                  { label: 'Consultant', value: val(uterus, 'RefDoctor') },
                ]}
              />
              <CraftPairs
                columns={1}
                labelWidth={88}
                items={[
                  { label: 'Cycle No.', value: val(uterus, 'IUIIDOff') || '1' },
                  { label: 'Date', value: iuiDate },
                  { label: 'Indication', value: val(analysis, 'IUIIndicationName', 'IndicationName') || summary.indication },
                  { label: 'Sample Source', value: val(analysis, 'SpermName') },
                  { label: 'Method Used', value: val(analysis, 'MtdName') },
                  { label: 'Abstinence', value: withUnit(val(analysis, 'IUIAAbstinence'), 'Days') },
                ]}
              />
            </div>
          </CraftSection>

          <UterusOvariesBlock uterus={uterus} summary={summary} />

          <FollicularSection follicular={follicular} remarks={val(uterus, 'Remarks', 'IUIOAdvice')} />

          <div className="grid grid-cols-[1fr_1.6fr] gap-1.5">
            <CraftSection no={5} title={isThaw ? 'Thaw Sample Details' : 'Semen Sample Details'} tone="teal">
              <CraftPairs
                columns={1}
                labelWidth={92}
                items={[
                  { label: 'Collection Date', value: fieldDate(analysis, 'IUIADate') },
                  { label: 'Received Time', value: prettyTime(val(analysis, 'iuivdate', 'IUIVDate')) },
                  { label: 'Appearance', value: val(analysis, 'AppName') },
                  { label: 'Colour', value: val(analysis, 'ColName') },
                  { label: 'Liquefaction', value: val(analysis, 'LiqName') },
                  { label: 'Liquefaction Time', value: withUnit(val(analysis, 'IUIATimeOfLiq'), 'Min.') },
                  { label: 'Viscosity', value: val(analysis, 'ViscoName') },
                  { label: 'pH', value: val(analysis, 'IUIApH') },
                  { label: 'Fructose', value: val(analysis, 'FrucName') },
                  { label: 'Agglutination', value: val(analysis, 'IUIAAgglut') },
                  { label: 'Antibodies', value: val(analysis, 'IUIAAntibodies') },
                  { label: 'Contamination', value: val(analysis, 'IUIAContaminationName') },
                ]}
              />
            </CraftSection>

            <CraftSection no={6} title="Semen Analysis" tone="blue">
              <CraftTable
                headerClass="bg-[#1A56A8] text-white"
                headers={['Parameter', isThaw ? 'Pre Freezing' : 'Before Processing', isThaw ? 'Post Thaw' : 'After Processing']}
                rows={[
                  ['Volume (ml)', val(analysis, 'IUIABVol'), val(analysis, 'IUIAAVol')],
                  ['Concentration (Million/ml)', val(analysis, 'IUIABSperms'), val(analysis, 'IUIAASperms')],
                  ['Total Count (Million)', fixed(beforeCount), fixed(afterCount)],
                  ['Total Motility (%)', val(analysis, 'IUIABMotility'), val(analysis, 'IUIAAMotility')],
                  ['Progressive Motility (%)', val(analysis, 'IUIABProgMotility'), val(analysis, 'IUIAAProgMotility')],
                  ['Grade I (Rapid)', val(analysis, 'IUIABGrade1'), val(analysis, 'IUIAAGrade1')],
                  ['Grade II (Slow)', val(analysis, 'IUIABGrade2'), val(analysis, 'IUIAAGrade2')],
                  ['Grade III (Slug.)', val(analysis, 'IUIABGrade3'), val(analysis, 'IUIAAGrade3')],
                  [
                    'Grade IV (NP)',
                    gradeFourFallback(analysis, 'IUIABGrade4', 'IUIABMotility'),
                    gradeFourFallback(analysis, 'IUIAAGrade4', 'IUIAAMotility'),
                  ],
                  ['Morphology (Normal Forms %)', morph, morph],
                  ['Velocity (µm/sec)', val(analysis, 'IUIAVelocity'), ''],
                  ['Linearity', val(analysis, 'LinName'), val(analysis, 'LinAName')],
                  ['WBC (per HPF)', val(analysis, 'IUIABWBC'), '0'],
                  ['RBC (per HPF)', val(analysis, 'IUIABRBC'), '0'],
                  ['Epithelial Cells (per HPF)', val(analysis, 'IUIABECell'), ''],
                  ['Round Cells (per HPF)', val(analysis, 'IUIABRCell'), ''],
                ]}
              />
            </CraftSection>
          </div>

          <div className="grid grid-cols-[1fr_1.2fr] gap-1.5">
            <CraftSection no={7} title={isThaw ? 'Sperm Thaw & Preparation' : 'Sperm Preparation Details'} tone="orange">
              <CraftPairs
                columns={1}
                labelWidth={96}
                items={[
                  { label: 'Preparation Method', value: val(analysis, 'MtdName') },
                  { label: 'Media Used', value: val(analysis, 'IUIAMediaUsed') },
                  { label: 'Media Lot No.', value: val(analysis, 'IUIAMediaLotNo') },
                  { label: 'Number of Washes', value: val(analysis, 'IUIAWashes') },
                  { label: 'Centrifugation', value: val(analysis, 'IUIACentrifugation') },
                  { label: 'Operator', value: val(analysis, 'LabOptName') },
                ]}
              />
            </CraftSection>

            <CraftSection no={8} title="Final Sample for IUI" tone="green">
              <CraftPairs
                columns={1}
                labelWidth={145}
                items={[
                  { label: 'Final Volume (ml)', value: val(analysis, 'IUIAAVol') },
                  { label: 'Final Concentration (Million/ml)', value: val(analysis, 'IUIAASperms') },
                  { label: 'Progressive Motility (%)', value: val(analysis, 'IUIAAProgMotility') },
                  { label: 'Total Motility (%)', value: val(analysis, 'IUIAAMotility') },
                ]}
              />
              <div className="mt-0.5 flex items-center justify-between gap-2 rounded bg-emerald-50 px-1.5 py-[1px] text-[9px] font-black text-[#1F8A4C]">
                <span>Total Motile Sperm Count (TMSC) (Million)</span>
                <span className="text-[11px]">{dash(fixed(tmsc))}</span>
              </div>
              <CraftStatus
                ok={suitable}
                prefix="Final Sample Status"
                label={recordedSuitable === 'NO' ? 'NOT SUITABLE FOR IUI' : suitable ? 'SUITABLE FOR IUI' : 'REVIEW BEFORE IUI'}
              />
            </CraftSection>
          </div>

          <div className="grid grid-cols-[1fr_1.2fr] gap-1.5">
            <CraftSection no={9} title="Post IUI Treatment" tone="navy">
              <ReportNote html={val(uterus, 'IUIOPostTreat')} />
            </CraftSection>
            <CraftSection no={10} title="Remarks" tone="purple">
              <ReportNote
                html={val(analysis, 'IUIARemarks') || val(uterus, 'IUIOAdvice', 'Remarks')}
                fallback={val(analysis, 'MtdName') ? `Sample processed by ${val(analysis, 'MtdName')} method.` : ''}
              />
            </CraftSection>
          </div>
        </div>

        <CraftFooter
          preparedBy={val(analysis, 'LabOptName')}
          verifiedTitle="Decided By"
          verifiedBy={val(analysis, 'IUIAFinalDecidedBy')}
          consultant={val(uterus, 'RefDoctor')}
          date={iuiDate}
        />
      </div>
    </CraftPage>
  );
}

export function IuiReportDocument({ summary, ctx }: { summary: IuiSummaryResult; ctx: IuiReportContext }) {
  const uterus = summary.sections.find((s) => s.name === 'Patient / Uterus & Ovaries')?.rows[0];
  const follicular = summary.sections.find((s) => s.name === 'Follicular Study')?.rows || [];
  const seen = new Set<string>();
  const analyses = (summary.sections.find((s) => s.name === 'IUI Analysis')?.rows || []).filter((row) => {
    const key = val(row, 'IUIAID');
    if (!key) return true;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  const variant = reportVariant(summary.indication);
  if (variant === 'HSA') {
    return (
      <CraftPaper>
        <HsaPage summary={summary} analysis={analyses[0]} uterus={uterus} ctx={ctx} />
      </CraftPaper>
    );
  }
  if (variant === 'SQA') {
    return (
      <CraftPaper>
        <SqaPage summary={summary} analysis={analyses[0]} uterus={uterus} ctx={ctx} />
      </CraftPaper>
    );
  }
  if (variant === 'TIC') {
    return (
      <CraftPaper>
        <TicPage summary={summary} analysis={analyses[0]} uterus={uterus} follicular={follicular} ctx={ctx} />
      </CraftPaper>
    );
  }

  const isDouble = summary.iuiKind === 'Double IUI';
  const pages = isDouble ? [analyses[0], analyses[1]] : [analyses[0]];

  return (
    <CraftPaper>
      {pages.map((analysis, index) => (
        <IuiPage
          key={index}
          summary={summary}
          analysis={analysis}
          uterus={uterus}
          follicular={follicular}
          ctx={ctx}
          pageNo={index + 1}
          pageCount={pages.length}
        />
      ))}
    </CraftPaper>
  );
}

export function IuiSummaryReport() {
  const { token } = useAuth();
  const { patId, satId, patientName, ready, selectedPatient } = usePatientIds();
  const [ids, setIds] = useState<IuiReportId[]>([]);
  const [selectedId, setSelectedId] = useState('0');
  const [loadingList, setLoadingList] = useState(false);
  const [loadingSummary, setLoadingSummary] = useState(false);
  const [error, setError] = useState('');
  const [summary, setSummary] = useState<IuiSummaryResult | null>(null);

  useEffect(() => {
    if (!token || !ready) return;
    let cancelled = false;
    setLoadingList(true);
    setError('');
    setSelectedId('0');
    setSummary(null);
    listIuiReportIds(token, patId, satId)
      .then((rows) => {
        if (cancelled) return;
        setIds(rows);
        if (rows[0]) setSelectedId(rows[0].iuiId);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof ApiError ? err.message : 'Failed to load IUI IDs.');
      })
      .finally(() => {
        if (!cancelled) setLoadingList(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, ready, patId, satId]);

  useEffect(() => {
    if (!token || !ready || selectedId === '0') {
      setSummary(null);
      return;
    }
    const selected = ids.find((row) => row.iuiId === selectedId);
    let cancelled = false;
    setLoadingSummary(true);
    setError('');
    loadIuiSummary(token, patId, satId, selectedId, selected?.label || '')
      .then((data) => {
        if (!cancelled) setSummary(data);
      })
      .catch((err) => {
        if (!cancelled) {
          setSummary(null);
          setError(err instanceof ApiError ? err.message : 'Failed to load IUI summary.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingSummary(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, ready, patId, satId, selectedId, ids]);

  const ctx: IuiReportContext = {
    patientName,
    uhid: selectedPatient?.uhid || String(patId),
    partner: selectedPatient?.partner || '',
    age: selectedPatient?.age ? String(selectedPatient.age) : '',
  };

  return (
    <PatientRequired>
      <SummaryWorkspace
        title="IUI Summary Report"
        token={token}
        patId={patId}
        patName={patientName}
        lockId={selectedId}
        selectLabel="IUI Cycle"
        selectValue={selectedId}
        onSelect={setSelectedId}
        options={ids.map((row) => ({
          id: row.iuiId,
          label: row.label,
          badge: row.iuiId,
          title: row.indication || row.label,
          subtitle: patientName,
        }))}
        selectDisabled={loadingList}
        ready={Boolean(summary) && !loadingSummary}
      >
        <ModuleAlerts error={error} />
        {!loadingList && !error && ids.length === 0 && (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center shadow-card print:hidden">
            <h3 className="text-base font-bold text-slate-900">No IUI / HSA Records Found</h3>
            <p className="mt-1 text-sm text-slate-500">
              There are no IUI or semen preparation reports recorded for{' '}
              <span className="font-semibold text-slate-700">{patientName || 'this patient'}</span> yet.
            </p>
          </div>
        )}
        {loadingSummary && (
          <div className="print:hidden mx-auto max-w-[210mm] space-y-3 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="h-7 w-72 animate-pulse rounded-lg bg-slate-200" />
            <div className="grid grid-cols-2 gap-3">
              <div className="h-24 animate-pulse rounded-xl bg-slate-100" />
              <div className="h-24 animate-pulse rounded-xl bg-slate-100" />
            </div>
            <div className="h-40 animate-pulse rounded-xl bg-slate-100" />
          </div>
        )}
        {summary && !loadingSummary && <IuiReportDocument summary={summary} ctx={ctx} />}
      </SummaryWorkspace>
    </PatientRequired>
  );
}
