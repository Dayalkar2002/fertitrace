'use client';

import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/contexts/auth-context';
import { ApiError } from '@/lib/api';
import { usePatientIds } from '@/components/clinical/clinical-shared';
import { val, fieldDate, prettyDate } from '@/components/reports/clinical-report';
import {
  CraftHeader,
  CraftPage,
  CraftPaper,
  CraftSection,
  CraftSignatures,
  CraftTable,
} from '@/components/reports/craft-report';
import {
  fetchDonorBloodGroups,
  fetchDonorPassbookLookups,
  fetchPassbookPatients,
  fetchSemenSelfSamples,
  loadPassbookReport,
  type DonorLabOption,
  type PassbookKind,
  type QrPatientOption,
  type ReportRow,
  type SemenSelfSampleRow,
} from '@/lib/services/reports';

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

function defaultRange(yearsBack = 3) {
  const to = new Date();
  const from = new Date();
  from.setFullYear(from.getFullYear() - yearsBack);
  return {
    fromDate: from.toISOString().slice(0, 10),
    toDate: to.toISOString().slice(0, 10),
  };
}

const MONTH_ABBR: Record<string, number> = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  oct: 9,
  nov: 10,
  dec: 11,
};

function toIsoDate(raw: string | undefined, fallback: string): string {
  const text = (raw || '').trim();
  if (!text) return fallback;

  let year = 0;
  let monthIndex = -1;
  let day = 0;

  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(text);
  const dMmmY = !iso ? /^(\d{1,2})[\/\- ]+([A-Za-z]{3,})[\/\- ]+(\d{4})/.exec(text) : null;
  const dmy = !iso && !dMmmY ? /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/.exec(text) : null;

  if (iso) {
    year = Number(iso[1]);
    monthIndex = Number(iso[2]) - 1;
    day = Number(iso[3]);
  } else if (dMmmY) {
    const mIdx = MONTH_ABBR[dMmmY[2].slice(0, 3).toLowerCase()];
    if (mIdx !== undefined) {
      year = Number(dMmmY[3]);
      monthIndex = mIdx;
      day = Number(dMmmY[1]);
    }
  } else if (dmy) {
    year = Number(dmy[3]);
    monthIndex = Number(dmy[2]) - 1;
    day = Number(dmy[1]);
  } else {
    const parsed = new Date(text);
    if (!Number.isNaN(parsed.getTime())) {
      year = parsed.getUTCFullYear();
      monthIndex = parsed.getUTCMonth();
      day = parsed.getUTCDate();
    }
  }

  if (year < 1753 || year > 9999 || monthIndex < 0 || monthIndex > 11 || day < 1 || day > 31) {
    return fallback;
  }
  const dt = new Date(Date.UTC(year, monthIndex, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== monthIndex ||
    dt.getUTCDate() !== day
  ) {
    return fallback;
  }
  const mm = String(monthIndex + 1).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${year}-${mm}-${dd}`;
}

/* -------------------------------------------------------------------------- */
/* 1. Frozen Semen Self Passbook (rptSemonSelf.aspx)                          */
/* -------------------------------------------------------------------------- */

export function PassbookSemenSelfReport() {
  const { token } = useAuth();
  const { patId, satId, patientName } = usePatientIds();
  const defaults = useMemo(() => defaultRange(5), []);

  const [mode, setMode] = useState<'samples' | 'report'>('samples');
  const [scope, setScope] = useState<'self' | 'all'>(() => (patId > 0 ? 'self' : 'all'));
  const [samples, setSamples] = useState<SemenSelfSampleRow[]>([]);
  const [patients, setPatients] = useState<QrPatientOption[]>([]);
  const [selectedPatId, setSelectedPatId] = useState<number>(patId > 0 ? patId : -1);
  const [viewMode, setViewMode] = useState<'Detailed' | 'Summary'>('Detailed');
  const [fromDate, setFromDate] = useState(defaults.fromDate);
  const [toDate, setToDate] = useState(defaults.toDate);
  const [selectedFreezeLabel, setSelectedFreezeLabel] = useState('');
  const [rows, setRows] = useState<ReportRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setScope(patId > 0 ? 'self' : 'all');
    setSelectedPatId(patId > 0 ? patId : -1);
    setSelectedFreezeLabel('');
  }, [patId]);

  useEffect(() => {
    if (!token) return;
    setLoading(true);
    setError('');
    Promise.all([
      fetchSemenSelfSamples(token, scope === 'all' ? 0 : patId, satId, scope),
      fetchPassbookPatients(token, satId),
    ])
      .then(([sList, patList]) => {
        setSamples(sList);
        setPatients(patList);
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Failed to load frozen semen samples.'))
      .finally(() => setLoading(false));
  }, [token, patId, satId, scope]);

  async function runReport(targetPatId: number, fDate = fromDate, tDate = toDate) {
    if (!token) return;
    const safeFrom = toIsoDate(fDate, defaults.fromDate);
    const safeTo = toIsoDate(tDate, defaults.toDate);
    if (safeFrom !== fDate) setFromDate(safeFrom);
    if (safeTo !== tDate) setToDate(safeTo);
    setLoading(true);
    setError('');
    try {
      const data = await loadPassbookReport(token, {
        kind: 'semen-self',
        patId: targetPatId,
        satId,
        fromDate: safeFrom,
        toDate: safeTo,
      });
      setRows(data);
      setMode('report');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load Semen Self Passbook.');
    } finally {
      setLoading(false);
    }
  }

  function handleSelectSample(s: SemenSelfSampleRow) {
    const fDate = toIsoDate(s.frozenDate, defaults.fromDate);
    const tDate = new Date().toISOString().slice(0, 10);
    setSelectedPatId(s.patId);
    setFromDate(fDate);
    setToDate(tDate);
    setSelectedFreezeLabel(`${s.freezingId} — ${s.patName}`);
    void runReport(s.patId, fDate, tDate);
  }

  function handleAllPatientsPassbook() {
    const tenYearsAgo = defaultRange(10);
    setSelectedPatId(-1);
    setFromDate(tenYearsAgo.fromDate);
    setToDate(tenYearsAgo.toDate);
    setSelectedFreezeLabel('All Patients Passbook Report');
    void runReport(-1, tenYearsAgo.fromDate, tenYearsAgo.toDate);
  }

  const headers = [
    'Patient Name',
    'Freezing ID',
    'Sample ID',
    'Frozen Date',
    'Frozen Total',
    'Date of Thaw / Discard',
    'Thaw ID',
    'Total Thaw',
    'Discard',
    'Balance',
  ];

  const tableRows = useMemo(
    () =>
      rows.map((r) => [
        val(r, 'PatName'),
        val(r, 'CycSelfSemenFreezingID'),
        val(r, 'SampleId'),
        fieldDate(r, 'FreezingDate') || val(r, 'FreezingDate'),
        val(r, 'FreezCount') || '0',
        fieldDate(r, 'Thawdate') || val(r, 'Thawdate'),
        val(r, 'ThawId'),
        val(r, 'TotalThaw') || '0',
        val(r, 'DiscardFlag') === '1' || val(r, 'DiscardFlag').toLowerCase() === 'true' ? 'Yes' : 'No',
        val(r, 'Balance') || '0',
      ]),
    [rows]
  );

  return (
    <div className="space-y-4">
      <div className="print:hidden rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-[210px] flex-1">
            <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">Patient</label>
            <select
              value={selectedPatId}
              onChange={(e) => {
                const v = Number(e.target.value);
                setSelectedPatId(v);
                setSelectedFreezeLabel('');
                if (v !== 0) void runReport(v);
              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold"
            >
              <option value={0}>Select Patient</option>
              <option value={-1}>ALL Patients</option>
              {patients.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">Report Type</label>
            <div className="flex gap-3 py-1.5 text-xs font-semibold">
              {(['Detailed', 'Summary'] as const).map((v) => (
                <label key={v} className="inline-flex items-center gap-1 cursor-pointer">
                  <input type="radio" checked={viewMode === v} onChange={() => setViewMode(v)} />
                  <span>{v}</span>
                </label>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">From Date</label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">To Date</label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
            />
          </div>

          <button
            type="button"
            onClick={() => void runReport(selectedPatId || -1)}
            className="rounded-lg bg-[#6345A6] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#523791]"
          >
            Generate
          </button>

          {mode === 'report' && (
            <>
              <button
                type="button"
                onClick={() => setMode('samples')}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                ← Available Samples
              </button>
              <button
                type="button"
                onClick={() => downloadCsv('semen-self-passbook.csv', headers, tableRows)}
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
            </>
          )}
        </div>

        {selectedFreezeLabel && (
          <div className="text-xs font-semibold text-[#6345A6]">Selected Sample: {selectedFreezeLabel}</div>
        )}
        {error && <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">{error}</div>}
      </div>

      {mode === 'samples' ? (
        <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs">
          <div className="border-b border-slate-100 bg-slate-50 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-extrabold uppercase tracking-wide text-slate-700">
              Semen Self Frozen Samples ·{' '}
              {scope === 'all' ? 'All Patients' : patientName || 'No Patient Selected'}
            </span>
            <div className="flex flex-wrap items-center gap-3">
              <div className="inline-flex items-center gap-2.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700">
                {(['self', 'all'] as const).map((s) => (
                  <label key={s} className="inline-flex items-center gap-1 cursor-pointer">
                    <input
                      type="radio"
                      name="semenSelfSampleScope"
                      checked={scope === s}
                      onChange={() => {
                        setScope(s);
                        setSelectedFreezeLabel('');
                      }}
                    />
                    <span>{s === 'self' ? 'Self' : 'All Patients'}</span>
                  </label>
                ))}
              </div>
              {scope === 'all' && (
                <button
                  type="button"
                  onClick={handleAllPatientsPassbook}
                  className="rounded-lg border border-[#6345A6]/30 bg-purple-50 px-2.5 py-1 text-[11px] font-bold text-[#6345A6] hover:bg-purple-100"
                >
                  All Patients Passbook
                </button>
              )}
              <span className="text-xs text-slate-500">{samples.length} sample(s)</span>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50/70 text-[11px] font-bold uppercase text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2">Patient</th>
                  <th className="px-3 py-2">Freezing ID</th>
                  <th className="px-3 py-2">Location</th>
                  <th className="px-3 py-2">Frozen Date</th>
                  <th className="px-3 py-2">Valid Till</th>
                  <th className="px-3 py-2">Vol / Conc / Mot</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {samples.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-slate-400">
                      {loading
                        ? 'Loading frozen semen samples...'
                        : scope === 'self' && patId <= 0
                          ? 'No patient selected. Select a patient or switch to All Patients to view passbook data.'
                          : scope === 'self'
                            ? 'No semen self samples available for the selected patient. Switch to All Patients to view all passbook records.'
                            : 'No semen self samples available for this clinic.'}
                    </td>
                  </tr>
                ) : (
                  samples.map((s) => (
                    <tr key={`${s.cycSsId}-${s.freezingId}`} className="hover:bg-slate-50">
                      <td className="px-3 py-2 font-semibold text-slate-900">{s.patName}</td>
                      <td className="px-3 py-2 font-mono font-bold text-[#6345A6]">{s.freezingId}</td>
                      <td className="px-3 py-2 font-mono text-[11px] text-slate-700">{s.location || '-'}</td>
                      <td className="px-3 py-2">{s.frozenDate || '-'}</td>
                      <td className="px-3 py-2">{s.validTill || '-'}</td>
                      <td className="px-3 py-2 text-slate-600">
                        {[s.vol && `${s.vol}mL`, s.sperms && `${s.sperms}M`, s.motility && `${s.motility}%`]
                          .filter(Boolean)
                          .join(' · ') || '-'}
                      </td>
                      <td className="px-3 py-2">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            s.status === 'Available'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : s.status === 'Thawed'
                                ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                : 'bg-red-50 text-red-700 border border-red-200'
                          }`}
                        >
                          {s.status}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => handleSelectSample(s)}
                          className="rounded-lg bg-[#6345A6] px-3 py-1 text-[11px] font-bold text-white hover:bg-[#523791]"
                        >
                          Select Passbook
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <CraftPaper>
          <CraftPage>
            <div className="space-y-2.5">
              <CraftHeader
                title="SEMEN SELF PASSBOOK"
                subtitle={`${viewMode} Statement · ${prettyDate(fromDate)} to ${prettyDate(toDate)}`}
                reportNo={selectedFreezeLabel || 'PASSBOOK'}
                reportedOn={prettyDate(new Date().toISOString().slice(0, 10))}
              />
              <CraftSection title="Cryopreservation & Thaw Ledger" tone="navy">
                <CraftTable headers={headers} rows={tableRows} />
              </CraftSection>
              <CraftSignatures boxes={[{ title: 'Andrologist' }, { title: 'Laboratory Incharge' }]} />
            </div>
          </CraftPage>
        </CraftPaper>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. Frozen Semen Donor Passbook (rptSemonDonor.aspx)                        */
/* -------------------------------------------------------------------------- */

export function PassbookSemenDonorReport() {
  const { token } = useAuth();
  const { satId } = usePatientIds();

  const [donorLabs, setDonorLabs] = useState<DonorLabOption[]>([]);
  const [bloodGroups, setBloodGroups] = useState<string[]>([]);
  const [donorLabId, setDonorLabId] = useState<number>(-1);
  const [bloodGroup, setBloodGroup] = useState<string>('ALL');
  const [letterhead, setLetterhead] = useState(false);
  const [rows, setRows] = useState<ReportRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!token) return;
    fetchDonorPassbookLookups(token)
      .then((res) => {
        setDonorLabs(res.donorLabs);
        setBloodGroups(res.bloodGroups);
      })
      .catch(() => {});
  }, [token]);

  async function runDonorReport(labId = donorLabId, bg = bloodGroup) {
    if (!token) return;
    setLoading(true);
    setError('');
    try {
      const data = await loadPassbookReport(token, {
        kind: 'semen-donor',
        donorLabId: labId,
        bloodGroup: bg,
        satId,
      });
      setRows(data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load Semen Donor Passbook.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void runDonorReport(-1, 'ALL');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, satId]);

  async function handleLabChange(newLabId: number) {
    setDonorLabId(newLabId);
    if (token) {
      const groups = await fetchDonorBloodGroups(token, newLabId).catch(() => []);
      if (groups.length) setBloodGroups(groups);
    }
    setBloodGroup('ALL');
    void runDonorReport(newLabId, 'ALL');
  }

  const headers = [
    'Donor Lab',
    'Donor ID',
    'Blood Group',
    'Frozen Qty',
    'Frozen Date',
    'Thaw ID',
    'Thaw No.',
    'Thaw Date',
    'Balance',
  ];

  const tableRows = useMemo(
    () =>
      rows.map((r) => [
        val(r, 'DonorLabname'),
        val(r, 'sdDonorID'),
        val(r, 'sdBloodGroup'),
        val(r, 'FreezCount') || val(r, 'sdsemenqty') || '0',
        fieldDate(r, 'FrozenDate') || val(r, 'FrozenDate'),
        val(r, 'ThawID'),
        val(r, 'TotalThaw') || '0',
        fieldDate(r, 'Thawdate') || val(r, 'Thawdate'),
        val(r, 'Balance') || '0',
      ]),
    [rows]
  );

  return (
    <div className="space-y-4">
      <div className="print:hidden rounded-2xl border border-slate-200 bg-white p-4 shadow-xs flex flex-wrap items-end gap-3">
        <div className="min-w-[200px]">
          <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">Donor Lab</label>
          <select
            value={donorLabId}
            onChange={(e) => void handleLabChange(Number(e.target.value))}
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold"
          >
            <option value={-1}>ALL Donor Labs</option>
            {donorLabs.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </div>

        <div className="min-w-[160px]">
          <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">Blood Group</label>
          <select
            value={bloodGroup}
            onChange={(e) => {
              setBloodGroup(e.target.value);
              void runDonorReport(donorLabId, e.target.value);
            }}
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold"
          >
            <option value="ALL">ALL</option>
            {bloodGroups.map((bg) => (
              <option key={bg} value={bg}>
                {bg}
              </option>
            ))}
          </select>
        </div>

        <label className="inline-flex items-center gap-1.5 py-2 text-xs font-semibold text-slate-700 cursor-pointer">
          <input type="checkbox" checked={letterhead} onChange={(e) => setLetterhead(e.target.checked)} />
          <span>Letterhead Format</span>
        </label>

        <div className="ml-auto flex gap-2">
          <button
            type="button"
            onClick={() => downloadCsv('semen-donor-passbook.csv', headers, tableRows)}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="rounded-lg bg-[#6345A6] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#523791]"
          >
            {loading ? 'Loading...' : 'Print Report'}
          </button>
        </div>
      </div>

      {error && <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">{error}</div>}

      <CraftPaper>
        <CraftPage>
          <div className="space-y-2.5">
            <CraftHeader
              title="FROZEN SEMEN DONOR PASSBOOK"
              subtitle={letterhead ? 'Letterhead Edition' : `Blood Group: ${bloodGroup}`}
              reportNo="DONOR-PB"
              reportedOn={prettyDate(new Date().toISOString().slice(0, 10))}
            />
            <CraftSection title="Donor Vials & Thaw Inventory" tone="teal">
              <CraftTable headers={headers} rows={tableRows} />
            </CraftSection>
            <CraftSignatures boxes={[{ title: 'Andrologist' }, { title: 'Laboratory Director' }]} />
          </div>
        </CraftPage>
      </CraftPaper>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 3. Oocytes / Embryos Self / Embryos Recipient / Oocytes Passbook           */
/* -------------------------------------------------------------------------- */

interface CryoPassbookConfig {
  title: string;
  subtitle: string;
  tone: 'navy' | 'teal' | 'purple' | 'blue';
  csvName: string;
  headers: string[];
  mapRow: (r: ReportRow, idx: number) => string[];
}

const CRYO_PASSBOOK_CONFIG: Record<
  Exclude<PassbookKind, 'semen-self' | 'semen-donor'>,
  CryoPassbookConfig
> = {
  oocytes: {
    title: 'FROZEN OOCYTES PASSBOOK',
    subtitle: 'Oocyte Retrieval, Freezing, Donation & Post-Thaw Survival',
    tone: 'blue',
    csvName: 'frozen-oocytes-passbook.csv',
    headers: [
      '#',
      'Patient',
      'Cycle ID',
      'Date',
      'Retrieved',
      'Used Fresh',
      'Donor',
      'Recd Donor',
      'Thaw Cycle',
      'Thawed',
      'Not Surv.',
      'Survived',
      'Recipient',
    ],
    mapRow: (r, idx) => [
      val(r, 'Rnum') || String(idx + 1),
      val(r, 'PatName'),
      val(r, 'Cycid', 'CycID'),
      fieldDate(r, 'FDate') || val(r, 'FDate'),
      val(r, 'TotalFresh') || '0',
      val(r, 'TotalusedF') || '0',
      val(r, 'Donor') || '-',
      val(r, 'TotalD') || '0',
      val(r, 'ThawCycle') || '-',
      val(r, 'TotalThaw') || '0',
      val(r, 'NotSurvivied') || '0',
      val(r, 'Survivied') || '0',
      val(r, 'RecipientName') || '-',
    ],
  },
  'embryos-self': {
    title: 'EMBRYOS SELF PASSBOOK',
    subtitle: 'Cleavage (ET) & Blastocyst (BT) Embryo Inventory & Running Balance',
    tone: 'purple',
    csvName: 'embryos-self-passbook.csv',
    headers: [
      'Patient',
      'Type',
      'Cycle ID',
      'Freeze Date',
      'Embryos',
      'ET Trf',
      'ET Frz',
      'ET Stk',
      'ET Disc',
      'ET Res',
      'ET Bal',
      'BT Trf',
      'BT Frz',
      'BT Stk',
      'BT Disc',
      'BT Bal',
    ],
    mapRow: (r) => [
      val(r, 'PatName'),
      val(r, 'CycOType'),
      val(r, 'CycID'),
      fieldDate(r, 'FreezeDate') || val(r, 'FreezeDate'),
      val(r, 'TotalEmbroys') || '0',
      val(r, 'ETEDSTransfer') || '0',
      val(r, 'ETEDSFreeze') || '0',
      val(r, 'ETEDSStuck') || '0',
      val(r, 'ETEDSDiscard') || '0',
      val(r, 'ETEDSDonateResearch') || '0',
      val(r, 'ETBalance') || '0',
      val(r, 'BTBDSTransfer') || '0',
      val(r, 'BTBDSFreeze') || '0',
      val(r, 'BTBDSStuck') || '0',
      val(r, 'BTBDSDiscard') || '0',
      val(r, 'BTBalance') || '0',
    ],
  },
  'embryos-recipient': {
    title: 'EMBRYOS RECIPIENT / DONATION PASSBOOK',
    subtitle: 'Donor-Origin Embryos Received, Thawed, Transferred & Balance',
    tone: 'teal',
    csvName: 'embryos-recipient-passbook.csv',
    headers: [
      'Patient',
      'Cycle ID',
      'Thaw Date',
      'Fresh Donated',
      'Fresh ET',
      'Fresh BT',
      'Thaw Survived',
      'Not Surv.',
      'Thaw ET',
      'Thaw BT',
      'ET Donated',
      'BT Donated',
      'Fresh Bal.',
    ],
    mapRow: (r) => [
      val(r, 'PatName'),
      val(r, 'CycID', 'cycId'),
      fieldDate(r, 'ThawCycleDate', 'ETEDThawDate') || val(r, 'ThawCycleDate'),
      val(r, 'TotalFreshDonated') || '0',
      val(r, 'totalFreshET') || '0',
      val(r, 'totalFreshBT') || '0',
      val(r, 'TotalSurvived') || val(r, 'TotalERSurvivedThaw') || '0',
      val(r, 'TotalNotSurvived') || '0',
      val(r, 'totalThawET') || '0',
      val(r, 'totalThawBT') || '0',
      val(r, 'ETDonate') || '0',
      val(r, 'BTDonate') || '0',
      val(r, 'BTFreshBalance') || '0',
    ],
  },
  'oocytes-passbook': {
    title: 'OOCYTES PASSBOOK STATEMENT',
    subtitle: 'Complete Retrieval, Fresh Allocation, Freezing, Thaw & Running Balance',
    tone: 'navy',
    csvName: 'oocytes-passbook-statement.csv',
    headers: [
      '#',
      'Patient',
      'Retrieval Cycle',
      'Cycle Date',
      'Retrieved',
      'Fresh',
      'Frozen',
      'Donor',
      'Recd',
      'Thaw Date',
      'Thaw Cycle',
      'Thawed',
      'Not Surv.',
      'Survived',
      'Recipient',
    ],
    mapRow: (r, idx) => [
      val(r, 'rowno') || String(idx + 1),
      val(r, 'nameofpat', 'PatName'),
      val(r, 'Retricycle'),
      fieldDate(r, 'cycledate') || val(r, 'cycledate'),
      val(r, 'totalrerival') || '0',
      val(r, 'freshOcyte') || '0',
      val(r, 'ocytefrozen') || '0',
      val(r, 'donor') || '-',
      val(r, 'receivefrmcnt') || '0',
      fieldDate(r, 'dateofthaw') || val(r, 'dateofthaw'),
      val(r, 'ThawCycleId') || '-',
      val(r, 'totalocytthaw') || '0',
      val(r, 'notsurvived') || '0',
      val(r, 'postthawsurvived') || '0',
      val(r, 'receipient') || '-',
    ],
  },
};

export function PassbookCryoTableReport({
  kind,
}: {
  kind: Exclude<PassbookKind, 'semen-self' | 'semen-donor'>;
}) {
  const { token } = useAuth();
  const { patId, satId } = usePatientIds();
  const cfg = CRYO_PASSBOOK_CONFIG[kind];
  const defaults = useMemo(() => defaultRange(3), []);

  const [patients, setPatients] = useState<QrPatientOption[]>([]);
  const [selectedPatId, setSelectedPatId] = useState<number>(patId || -1);
  const [fromDate, setFromDate] = useState(defaults.fromDate);
  const [toDate, setToDate] = useState(defaults.toDate);
  const [rows, setRows] = useState<ReportRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!token) return;
    fetchPassbookPatients(token, satId)
      .then((patList) => {
        setPatients(patList);
      })
      .catch(() => {});
  }, [token, satId]);

  async function runReport(targetPat = selectedPatId, fDate = fromDate, tDate = toDate) {
    if (!token) return;
    setLoading(true);
    setError('');
    try {
      const data = await loadPassbookReport(token, {
        kind,
        patId: targetPat,
        satId,
        fromDate: fDate,
        toDate: tDate,
      });
      setRows(data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : `Failed to load ${cfg.title}.`);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void runReport(patId || -1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, kind, satId]);

  const tableRows = useMemo(() => rows.map((r, i) => cfg.mapRow(r, i)), [rows, cfg]);

  return (
    <div className="space-y-4">
      <div className="print:hidden rounded-2xl border border-slate-200 bg-white p-4 shadow-xs flex flex-wrap items-end gap-3">
        <div className="min-w-[220px] flex-1">
          <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">Patient Filter</label>
          <select
            value={selectedPatId}
            onChange={(e) => {
              const v = Number(e.target.value);
              setSelectedPatId(v);
              void runReport(v);
            }}
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold"
          >
            <option value={-1}>ALL Patients</option>
            {patients.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">From Date</label>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
          />
        </div>
        <div>
          <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">To Date</label>
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
          />
        </div>

        <button
          type="button"
          onClick={() => void runReport()}
          className="rounded-lg bg-[#6345A6] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#523791]"
        >
          {loading ? 'Loading...' : 'Generate'}
        </button>

        <button
          type="button"
          onClick={() => downloadCsv(cfg.csvName, cfg.headers, tableRows)}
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

      {error && <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">{error}</div>}

      <CraftPaper>
        <CraftPage>
          <div className="space-y-2.5">
            <CraftHeader
              title={cfg.title}
              subtitle={`${cfg.subtitle} · ${prettyDate(fromDate)} to ${prettyDate(toDate)}`}
              reportNo={kind.toUpperCase()}
              reportedOn={prettyDate(new Date().toISOString().slice(0, 10))}
            />
            <CraftSection title={`${cfg.title} (${tableRows.length} rows)`} tone={cfg.tone}>
              <CraftTable headers={cfg.headers} rows={tableRows} />
            </CraftSection>
            <CraftSignatures boxes={[{ title: 'Embryologist' }, { title: 'Laboratory Incharge' }]} />
          </div>
        </CraftPage>
      </CraftPaper>
    </div>
  );
}
