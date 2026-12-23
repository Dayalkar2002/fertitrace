'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/contexts/auth-context';
import { ApiError } from '@/lib/api';
import { ModuleAlerts, PatientRequired, usePatientIds } from '@/components/clinical/clinical-shared';
import type { MediaPrintData } from '@/lib/types/media';
import { prettyDate } from '@/components/reports/clinical-report';
import {
  CraftHeader,
  CraftPage,
  CraftPaper,
  CraftSection,
  CraftSignatures,
  CraftTable,
} from '@/components/reports/craft-report';
import {
  listPicturesCycles,
  loadPicturesPrintData,
  loadStatistics,
  type PicturesCycleOption,
  type StatisticsKind,
  type StatisticsResult,
} from '@/lib/services/reports';

function statsDefaultDates() {
  const from = new Date();
  from.setMonth(from.getMonth() - 6);
  return {
    fromDate: from.toISOString().slice(0, 10),
    toDate: new Date().toISOString().slice(0, 10),
  };
}

function downloadCsv(filename: string, headers: string[], rows: string[][]) {
  const esc = (v: string) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/* -------------------------------------------------------------------------- */
/* 1. Statistics Report (Fresh Cycles, Frozen Cycles, Ratios - RptRatio.aspx) */
/* -------------------------------------------------------------------------- */

export function StatisticsReport({ defaultKind = 'fresh-cycles' }: { defaultKind?: StatisticsKind }) {
  const { token } = useAuth();
  const { satId } = usePatientIds();
  const defaults = useMemo(() => statsDefaultDates(), []);

  const [kind, setKind] = useState<StatisticsKind>(defaultKind);
  const [fromDate, setFromDate] = useState(defaults.fromDate);
  const [toDate, setToDate] = useState(defaults.toDate);
  const [data, setData] = useState<StatisticsResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setKind(defaultKind);
  }, [defaultKind]);

  async function runStats(targetKind = kind, f = fromDate, t = toDate) {
    if (!token) return;
    setLoading(true);
    setError('');
    try {
      const res = await loadStatistics(token, targetKind, f, t, satId);
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load cycle statistics.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void runStats(kind, fromDate, toDate);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, kind, satId]);

  const titleMap: Record<StatisticsKind, string> = {
    'fresh-cycles': 'FRESH CYCLES STATISTICS',
    'frozen-cycles': 'FROZEN CYCLES STATISTICS',
    ratios: 'CLINICAL KPI RATIOS (spAllFormulas)',
  };

  const cycleHeaders = ['Cycle ID', 'Patient Name', 'Age', 'Type', 'Date', 'Doctor', 'ET', 'BT', 'Outcome', 'Delivery Status'];
  const cycleRows = (data?.cycles ?? []).map((c) => [
    c.cycId,
    c.patName,
    c.patAge || '-',
    c.cycleType,
    c.cycleDate,
    c.doctorName || '-',
    String(c.etCount),
    String(c.btCount),
    c.outcome,
    c.deliveryStatus,
  ]);

  const ratioHeaders = ['Ratio / Indicator', 'Value', 'Numerator', 'Denominator'];
  const ratioRows = (data?.ratios ?? []).map((r) => [
    r.qtype,
    r.ratio,
    r.ntotal || r.n1,
    r.dtotal || r.d1,
  ]);

  return (
    <div className="space-y-4">
      <div className="print:hidden rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
            {[
              { id: 'fresh-cycles' as const, label: 'Fresh Cycles' },
              { id: 'frozen-cycles' as const, label: 'Frozen Cycles' },
              { id: 'ratios' as const, label: 'Clinical Ratios' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setKind(tab.id)}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                  kind === tab.id ? 'bg-[#6345A6] text-white shadow-xs' : 'text-slate-600 hover:bg-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-end gap-2">
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500">From</label>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500">To</label>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs"
              />
            </div>
            <button
              type="button"
              disabled={loading}
              onClick={() => void runStats()}
              className="rounded-lg bg-[#6345A6] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#523791]"
            >
              {loading ? 'Loading...' : 'Generate'}
            </button>
            <button
              type="button"
              onClick={() =>
                kind === 'ratios'
                  ? downloadCsv('clinical-ratios.csv', ratioHeaders, ratioRows)
                  : downloadCsv(`${kind}-statistics.csv`, cycleHeaders, cycleRows)
              }
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              CSV
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
            >
              Print
            </button>
          </div>
        </div>

        {data && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5 pt-1">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="text-[11px] font-semibold text-slate-500">Total Cycles</div>
              <div className="text-xl font-black text-slate-900">{data.summary.totalCycles}</div>
            </div>
            <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-3">
              <div className="text-[11px] font-semibold text-blue-700">Transfers (ET/BT)</div>
              <div className="text-xl font-black text-blue-900">{data.summary.etTransfers}</div>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
              <div className="text-[11px] font-semibold text-emerald-800">Pregnant</div>
              <div className="text-xl font-black text-emerald-800">
                {data.summary.pregnantCount} ({data.summary.pregnancyRate}%)
              </div>
            </div>
            <div className="rounded-xl border border-purple-200 bg-purple-50/70 p-3">
              <div className="text-[11px] font-semibold text-[#6345A6]">Ongoing / Delivered</div>
              <div className="text-xl font-black text-[#6345A6]">{data.summary.ongoingOrDelivered}</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="text-[11px] font-semibold text-slate-500">Mean Female Age</div>
              <div className="text-xl font-black text-slate-900">
                {data.summary.meanAge ? `${data.summary.meanAge} yrs` : '-'}
              </div>
            </div>
          </div>
        )}
      </div>

      <ModuleAlerts error={error} />

      {data && (
        <CraftPaper>
          <CraftPage>
            <div className="space-y-3">
              <CraftHeader
                title={titleMap[kind]}
                subtitle={`Period: ${prettyDate(fromDate)} to ${prettyDate(toDate)}`}
                reportNo={kind.toUpperCase()}
                reportedOn={prettyDate(new Date().toISOString().slice(0, 10))}
              />

              {kind !== 'ratios' && (
                <CraftSection title={`Cycle Outcome Register (${cycleRows.length})`} tone="navy">
                  <CraftTable headers={cycleHeaders} rows={cycleRows} />
                </CraftSection>
              )}

              {ratioRows.length > 0 && (
                <CraftSection title="Clinical Success Ratios (spAllFormulas)" tone="purple">
                  <CraftTable headers={ratioHeaders} rows={ratioRows} />
                </CraftSection>
              )}

              <CraftSignatures boxes={[{ title: 'Clinical Coordinator' }, { title: 'Medical Director' }]} />
            </div>
          </CraftPage>
        </CraftPaper>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. Clinical Pictures Report (RptEmbryosPictures.aspx / Media.aspx)         */
/* -------------------------------------------------------------------------- */

export function PicturesReport() {
  const { token } = useAuth();
  const { patId, satId, ready } = usePatientIds();

  const [cycles, setCycles] = useState<PicturesCycleOption[]>([]);
  const [selectedCycle, setSelectedCycle] = useState('');
  const [printData, setPrintData] = useState<MediaPrintData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!token || !ready) return;
    setLoading(true);
    setError('');
    setSelectedCycle('');
    setPrintData(null);
    listPicturesCycles(token, patId, satId)
      .then((rows) => {
        setCycles(rows);
        if (rows[0]) setSelectedCycle(rows[0].cycId);
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Failed to load cycles for pictures.'))
      .finally(() => setLoading(false));
  }, [token, ready, patId, satId]);

  useEffect(() => {
    if (!token || !ready || !selectedCycle) {
      setPrintData(null);
      return;
    }
    setLoading(true);
    setError('');
    loadPicturesPrintData(token, patId, satId, selectedCycle)
      .then((res) => setPrintData(res))
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Failed to load selected cycle pictures.'))
      .finally(() => setLoading(false));
  }, [token, ready, patId, satId, selectedCycle]);

  if (!ready) {
    return (
      <div className="space-y-4">
        <PatientRequired>
          <></>
        </PatientRequired>
      </div>
    );
  }

  const pictures = printData?.pictures ?? [];
  const pictureHeading = (() => {
    if (!pictures.length) return 'EMBRYOS PICTURES REPORT';
    const allSemen = pictures.every((pic) => Number(pic.catId) === 2);
    if (allSemen) return 'SEMEN PICTURES REPORT';
    const allSemenOrIui = pictures.every((pic) => Number(pic.catId) === 2 || Number(pic.catId) === 9);
    if (allSemenOrIui || (selectedCycle || '').trim().toUpperCase().startsWith('IUI')) {
      return 'SEMEN / IUI PICTURES REPORT';
    }
    return 'EMBRYOS PICTURES REPORT';
  })();

  return (
    <div className="space-y-4">
      <div className="print:hidden rounded-2xl border border-slate-200 bg-white p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[260px]">
          <label className="text-xs font-extrabold uppercase tracking-wide text-slate-500">
            Select Cycle:
          </label>
          <select
            value={selectedCycle}
            disabled={loading}
            onChange={(e) => setSelectedCycle(e.target.value)}
            className="min-w-[260px] flex-1 max-w-md rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold"
          >
            <option value="">{loading ? 'Loading cycles...' : 'Select Cycle (ART / IUI)'}</option>
            {cycles.map((c) => (
              <option key={c.cycId} value={c.cycId}>
                {c.displayLabel}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/media"
            className="rounded-lg border border-purple-200 bg-purple-50 px-3.5 py-1.5 text-xs font-bold text-[#6345A6] hover:bg-purple-100"
          >
            Manage / Select Photos in Media →
          </Link>
          <button
            type="button"
            disabled={!pictures.length}
            onClick={() => window.print()}
            className="rounded-lg bg-[#6345A6] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#523791] disabled:opacity-45"
          >
            Print Pictures Report
          </button>
        </div>
      </div>

      <ModuleAlerts error={error} />

      {printData && pictures.length === 0 && !loading && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-6 text-center text-sm text-amber-900">
          No printable pictures are selected for <strong>{selectedCycle}</strong>. Open{' '}
          <Link href="/media" className="font-bold underline">
            Media Management
          </Link>{' '}
          and tick <em>&quot;Select for report&quot;</em> on image files.
        </div>
      )}

      {printData && pictures.length > 0 && (
        <CraftPaper>
          <CraftPage>
            <div className="space-y-3">
              <CraftHeader
                title={pictureHeading}
                subtitle={`${printData.patient.patName} · Cycle ${printData.cycle.cycId}`}
                reportNo={printData.cycle.cycId}
                reportedOn={prettyDate(new Date().toISOString().slice(0, 10))}
              />

              <div className="grid grid-cols-3 gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[10px]">
                <div>
                  <span className="font-semibold text-slate-500">Patient:</span>{' '}
                  <span className="font-bold text-slate-900">{printData.patient.patName}</span>
                </div>
                <div>
                  <span className="font-semibold text-slate-500">Age / Partner:</span>{' '}
                  <span className="font-bold text-slate-900">
                    {printData.patient.patAge ? `${printData.patient.patAge} Yrs` : '-'}
                    {printData.patient.husbandName ? ` / ${printData.patient.husbandName}` : ''}
                  </span>
                </div>
                <div>
                  <span className="font-semibold text-slate-500">Selected Images:</span>{' '}
                  <span className="font-bold text-slate-900">{pictures.length}</span>
                </div>
              </div>

              <CraftSection title="Selected Embryo / Clinical Microscopy Pictures" tone="navy">
                <div className="grid grid-cols-2 gap-3 p-1">
                  {pictures.map((pic) => (
                    <div
                      key={pic.mediaId}
                      className="overflow-hidden rounded-lg border border-slate-200 bg-white flex flex-col"
                    >
                      <div className="aspect-[4/3] bg-slate-950 flex items-center justify-center overflow-hidden">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={pic.url}
                          alt={pic.fileName}
                          className="h-full w-full object-contain"
                        />
                      </div>
                      <div className="border-t border-slate-100 px-2.5 py-1.5 text-[9.5px] font-bold text-slate-800">
                        {[pic.fileName, pic.catName, pic.dateOfCreation].filter(Boolean).join('  |  ')}
                      </div>
                    </div>
                  ))}
                </div>
              </CraftSection>

              <CraftSignatures boxes={[{ title: 'Embryologist' }, { title: 'Laboratory Incharge' }]} />
            </div>
          </CraftPage>
        </CraftPaper>
      )}
    </div>
  );
}
