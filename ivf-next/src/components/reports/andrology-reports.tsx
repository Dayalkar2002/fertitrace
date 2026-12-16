'use client';

import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/contexts/auth-context';
import { ApiError } from '@/lib/api';
import { ModuleAlerts, PatientRequired, usePatientIds } from '@/components/clinical/clinical-shared';
import { fieldDate, prettyDate, val } from '@/components/reports/clinical-report';
import {
  CraftHeader,
  CraftPage,
  CraftPairs,
  CraftPaper,
  CraftSection,
  CraftSignatures,
} from '@/components/reports/craft-report';
import {
  listSemenFreezeIds,
  loadSemenFreezeSummary,
  loadSemenValidTill,
  type SemenFreezeOption,
  type SemenSelfFreezeResult,
  type SemenValidTillResult,
  type ValidTillStatus,
} from '@/lib/services/reports';

function withUnit(v: string, unit: string) {
  const s = v.trim();
  if (!s) return '';
  return unit ? `${s} ${unit}` : s;
}

/* -------------------------------------------------------------------------- */
/* 1. Semen Self Freeze Report (RptSemenSelfFreeze.aspx / .cs)                */
/* -------------------------------------------------------------------------- */

export function SemenSelfFreezeReport() {
  const { token } = useAuth();
  const { patId, satId, patientName, ready } = usePatientIds();

  const [options, setOptions] = useState<SemenFreezeOption[]>([]);
  const [selectedId, setSelectedId] = useState('0');
  const [loadingList, setLoadingList] = useState(false);
  const [loadingReport, setLoadingReport] = useState(false);
  const [error, setError] = useState('');
  const [summary, setSummary] = useState<SemenSelfFreezeResult | null>(null);

  useEffect(() => {
    if (!token || !ready) return;
    let cancelled = false;
    setLoadingList(true);
    setError('');
    setSelectedId('0');
    setSummary(null);
    listSemenFreezeIds(token, patId, satId)
      .then((list) => {
        if (cancelled) return;
        setOptions(list);
        if (list[0]) setSelectedId(list[0].freezingId);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof ApiError ? err.message : 'Failed to load freezing records.');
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
    let cancelled = false;
    setLoadingReport(true);
    setError('');
    loadSemenFreezeSummary(token, patId, satId, selectedId)
      .then((res) => {
        if (!cancelled) setSummary(res);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof ApiError ? err.message : 'Failed to load Semen Self Freeze summary.');
      })
      .finally(() => {
        if (!cancelled) setLoadingReport(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, ready, patId, satId, selectedId]);

  if (!ready) {
    return (
      <div className="space-y-4">
        <PatientRequired>
          <></>
        </PatientRequired>
      </div>
    );
  }

  const row = summary?.row;
  const patDisplay = (() => {
    const pName = val(row, 'PatName') || patientName;
    const hName = val(row, 'PatHusbName');
    if (hName && hName.toLowerCase() !== pName.toLowerCase()) {
      return `${hName} H/O ${pName}`;
    }
    return pName;
  })();

  const normo = (() => {
    const n1 = val(row, 'CycNMPH1', 'IUIANMPH1');
    const n2 = val(row, 'CycNMPH2', 'IUIANMPH2');
    if (!n1 && !n2) return '';
    return `${n1 || '0'}/${n2 || '0'}`;
  })();

  return (
    <div className="space-y-4">
      <div className="print:hidden rounded-2xl border border-slate-200 bg-white p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 min-w-[260px] flex-1">
          <label className="text-xs font-extrabold uppercase tracking-wide text-slate-500 shrink-0">
            Freezing ID:
          </label>
          <select
            value={selectedId}
            disabled={loadingList}
            onChange={(e) => setSelectedId(e.target.value)}
            className="min-w-[260px] flex-1 max-w-md rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900"
          >
            <option value="0">{loadingList ? 'Loading freezing IDs...' : 'Select Semen Self ID'}</option>
            {options.map((opt) => (
              <option key={opt.freezingId} value={opt.freezingId}>
                {opt.displayText}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          disabled={!summary || loadingReport}
          onClick={() => window.print()}
          className="rounded-lg bg-[#6345A6] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#523791] disabled:opacity-45"
        >
          {loadingReport ? 'Loading...' : 'Print Summary'}
        </button>
      </div>

      <ModuleAlerts error={error} />

      {!summary && !loadingReport && !loadingList && (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          {options.length === 0
            ? 'No Semen Self Freezing records exist for the selected patient.'
            : 'Select a Semen Self Freezing ID above to view the printable report.'}
        </div>
      )}

      {summary && row && (
        <CraftPaper>
          <CraftPage>
            <div className="space-y-2.5">
              <CraftHeader
                title="SEMEN SELF FREEZING REPORT"
                subtitle="Cryopreservation & Analysis Summary"
                reportNo={summary.freezingId}
                reportedOn={prettyDate(fieldDate(row, 'CycSSCreationDate')) || prettyDate(new Date().toISOString().slice(0, 10))}
              />

              <CraftSection no={1} title="Patient & Freezing Details" tone="navy">
                <CraftPairs
                  columns={2}
                  items={[
                    { label: 'Patient Name', value: patDisplay },
                    { label: 'Freezing ID', value: val(row, 'CycSelfSemenFreezingID') || summary.freezingId },
                    { label: 'Indication', value: 'Freezing' },
                    { label: 'Storage Location', value: summary.location || val(row, 'CycSSLocation', 'Location') },
                    { label: 'Sperm ID', value: 'Husband' },
                    { label: 'Freezing Date', value: fieldDate(row, 'CycSSCreationDate') || val(row, 'CycSSCreationDate') },
                    { label: 'Lab Operator', value: val(row, 'LabOptName') },
                    { label: 'Valid Till', value: fieldDate(row, 'CycValidTill') || val(row, 'CycValidTill') },
                    { label: 'Coll. Problem', value: val(row, 'CollProbName', 'CycCollProb') },
                    { label: 'Abstinence', value: withUnit(val(row, 'CycAbstinence'), 'Days') },
                    { label: 'Contamination', value: val(row, 'ContaminationName', 'CycContamination') },
                    { label: 'Method', value: val(row, 'MtdName', 'Method') },
                  ]}
                />
              </CraftSection>

              <CraftSection no={2} title="Pre-Freezing Analysis" tone="teal">
                <CraftPairs
                  columns={2}
                  items={[
                    { label: 'Appearance', value: val(row, 'AppName', 'CycAppName') },
                    { label: 'Volume', value: withUnit(val(row, 'CycABVol'), 'mL') },
                    { label: 'Color', value: val(row, 'ColName', 'CycColName') },
                    { label: 'Total Sperms', value: withUnit(val(row, 'CycABSperms'), 'M/mL') },
                    { label: 'Viscosity', value: val(row, 'ViscoName', 'CycViscoName') },
                    { label: 'Total Motility', value: withUnit(val(row, 'CycABMotility'), '%') },
                    { label: 'Normomorphs', value: normo },
                    { label: 'Prog. Motility', value: withUnit(val(row, 'CycABProgMotility'), '%') },
                    { label: 'Liquefaction', value: val(row, 'LiqName', 'CycLiqName') },
                    { label: 'Grade I / II / III / IV', value: `${val(row, 'CycABGrade1') || '-'}% / ${val(row, 'CycABGrade2') || '-'}% / ${val(row, 'CycABGrade3') || '-'}% / ${val(row, 'CycABGrade4') || '-'}%` },
                    { label: 'Time of Liq.', value: withUnit(val(row, 'CycTimeOfLiq'), 'Min.') },
                    { label: 'WBC / RBC', value: `${val(row, 'CycABWBC') || '-'} / ${val(row, 'CycABRBC') || '-'}` },
                    { label: 'Agglutination', value: val(row, 'CycAgglut', 'Agglut') },
                    { label: 'Epith / Round Cells', value: `${val(row, 'CycABECell') || '-'} / ${val(row, 'CycABRCell') || '-'}` },
                    { label: 'Fructose / pH', value: `${val(row, 'FrucName') || '-'} / ${val(row, 'CycpH') || '-'}` },
                    { label: 'Antibodies', value: val(row, 'CycAntibodies', 'Antibodies') },
                    { label: 'Velocity / Linearity', value: `${withUnit(val(row, 'CycVelocity'), 'r/s') || '-'} · ${val(row, 'LinName') || '-'}` },
                  ]}
                />
              </CraftSection>

              <CraftSection no={3} title="Impression" tone="purple">
                <p className="text-[10px] font-semibold text-slate-800 py-0.5">
                  {val(row, 'Impression') || 'Frozen semen sample stored under LN2 storage.'}
                </p>
              </CraftSection>

              <CraftSignatures boxes={[{ title: 'Lab Operator / Embryologist' }, { title: 'Authorised Signatory' }]} />
            </div>
          </CraftPage>
        </CraftPaper>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. Semen Self - Valid Till Report (RptSemenSelfFreezeValidTill.aspx)       */
/* -------------------------------------------------------------------------- */

function validTillDefaults() {
  const from = new Date();
  from.setMonth(from.getMonth() - 3);
  const to = new Date();
  to.setMonth(to.getMonth() + 1);
  return {
    fromDate: from.toISOString().slice(0, 10),
    toDate: to.toISOString().slice(0, 10),
  };
}

export function SemenValidTillReport() {
  const { token } = useAuth();
  const { satId } = usePatientIds();
  const defaults = useMemo(() => validTillDefaults(), []);

  const [fromDate, setFromDate] = useState(defaults.fromDate);
  const [toDate, setToDate] = useState(defaults.toDate);
  const [statusFilter, setStatusFilter] = useState<'ALL' | ValidTillStatus>('ALL');
  const [data, setData] = useState<SemenValidTillResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function generateReport(f = fromDate, t = toDate) {
    if (!token) return;
    if (!f || !t) {
      setError('Please select both From and To dates.');
      return;
    }
    if (new Date(t) < new Date(f)) {
      setError('To date cannot be earlier than From date.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await loadSemenValidTill(token, f, t, satId);
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not generate Valid Till report.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void generateReport();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, satId]);

  const filteredRows = useMemo(() => {
    const all = data?.rows ?? [];
    if (statusFilter === 'ALL') return all;
    return all.filter((r) => r.status === statusFilter);
  }, [data, statusFilter]);

  return (
    <div className="space-y-4">
      <div className="print:hidden rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50/70 via-white to-teal-50/50 p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
              Cryopreservation — Semen Self
            </p>
            <h2 className="text-lg font-extrabold text-slate-900">Valid Till Monitor</h2>
            <p className="text-xs text-slate-500">
              Review frozen semen samples by validity window. Expired and expiring-within-30-days samples are highlighted automatically.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
            >
              Print Report
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">From Date</label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">To Date</label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
            />
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => void generateReport()}
            className="rounded-lg bg-emerald-700 px-4 py-1.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
          >
            {loading ? 'Loading...' : 'Generate'}
          </button>

          <div className="ml-auto flex flex-wrap gap-1.5 text-xs">
            {(['ALL', 'Expired', 'Expiring soon', 'Valid'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setStatusFilter(s)}
                className={`rounded-full px-3 py-1 text-[11px] font-bold transition border ${
                  statusFilter === s
                    ? 'bg-emerald-700 text-white border-emerald-700'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {s === 'ALL' ? 'All' : s}
              </button>
            ))}
          </div>
        </div>

        {error && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</div>}

        {data && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="text-[11px] font-semibold text-slate-500">Total Samples</div>
              <div className="mt-0.5 text-2xl font-black text-emerald-900">{data.stats.total}</div>
            </div>
            <div className="rounded-xl border border-red-200 bg-red-50/70 p-3">
              <div className="text-[11px] font-semibold text-red-700">Expired</div>
              <div className="mt-0.5 text-2xl font-black text-red-700">{data.stats.expired}</div>
            </div>
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3">
              <div className="text-[11px] font-semibold text-amber-800">Expiring in 30 Days</div>
              <div className="mt-0.5 text-2xl font-black text-amber-700">{data.stats.soon}</div>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
              <div className="text-[11px] font-semibold text-emerald-800">Valid</div>
              <div className="mt-0.5 text-2xl font-black text-emerald-700">{data.stats.valid}</div>
            </div>
          </div>
        )}
      </div>

      {/* Results Table */}
      <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs">
        <div className="border-b border-slate-100 bg-slate-50 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-extrabold uppercase tracking-wide text-slate-700">
            Samples in Validity Window ({filteredRows.length})
          </span>
          <div className="flex flex-wrap gap-2 text-[10px] font-bold">
            <span className="rounded-full bg-red-50 text-red-700 border border-red-200 px-2.5 py-0.5">● Expired</span>
            <span className="rounded-full bg-amber-50 text-amber-800 border border-amber-200 px-2.5 py-0.5">● Expiring Soon (≤30d)</span>
            <span className="rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-0.5">● Valid</span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/70 text-[11px] font-bold uppercase text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5">Patient Name</th>
                <th className="px-4 py-2.5">Freezing ID</th>
                <th className="px-4 py-2.5">Location</th>
                <th className="px-4 py-2.5">Frozen Date</th>
                <th className="px-4 py-2.5">Valid Till</th>
                <th className="px-4 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                    {loading ? 'Loading samples...' : 'No frozen semen samples found in this validity window.'}
                  </td>
                </tr>
              ) : (
                filteredRows.map((row, i) => {
                  const statusClass =
                    row.status === 'Expired'
                      ? 'bg-red-50 text-red-700 border-red-200'
                      : row.status === 'Expiring soon'
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : 'bg-emerald-50 text-emerald-700 border-emerald-200';
                  const validCellClass =
                    row.status === 'Expired'
                      ? 'bg-red-50/60 text-red-800 font-bold'
                      : row.status === 'Expiring soon'
                        ? 'bg-amber-50/60 text-amber-900 font-bold'
                        : 'text-slate-700';

                  return (
                    <tr key={`${row.freezingId}-${i}`} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-semibold text-slate-900">{row.patName || '-'}</td>
                      <td className="px-4 py-2.5 font-mono font-bold text-emerald-800">{row.freezingId}</td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-slate-600">{row.location || '-'}</td>
                      <td className="px-4 py-2.5 text-slate-700">{row.frozenDate}</td>
                      <td className={`px-4 py-2.5 ${validCellClass}`}>{row.validTill}</td>
                      <td className="px-4 py-2.5">
                        <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${statusClass}`}>
                          <span>●</span>
                          <span>{row.status}</span>
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
