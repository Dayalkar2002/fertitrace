'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ModuleAlerts, PatientRequired, usePatientIds } from '@/components/clinical/clinical-shared';
import { useAuth } from '@/contexts/auth-context';
import { ApiError } from '@/lib/api';
import { cleanRichHtmlText } from '@/lib/iui-flow';
import { asBool } from '@/lib/services/clinical-modules';
import { IuiListRow, listIui, unlockIui } from '@/lib/services/iui';

function formatDate(value: string | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime())
    ? String(value)
    : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

const STATUS_MESSAGES: Record<string, string> = {
  saved: 'IUI Saved Successfully',
  updated: 'IUI Updated Successfully',
  deleted: 'IUI Deleted Successfully',
  cancelled: 'IUI Cancelled Successfully',
};

export function IuiList() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { token } = useAuth();
  const { patId, satId, patientName, ready } = usePatientIds();
  const [rows, setRows] = useState<IuiListRow[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(() => {
    const status = searchParams.get('status') || '';
    return STATUS_MESSAGES[status] || '';
  });

  const load = useCallback(async () => {
    if (!token || !ready) return;
    setLoading(true);
    setError('');
    try {
      setRows(await listIui(token, patId, satId));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load IUI list.');
    } finally {
      setLoading(false);
    }
  }, [token, ready, patId, satId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleUnlock(row: IuiListRow) {
    if (!token) return;
    setError('');
    setSuccess('');
    try {
      const res = await unlockIui(token, { patId, cycleId: row.IUIID, patName: patientName });
      setSuccess(res.message || 'Successfully unlocked this cycle.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to unlock cycle.');
    }
  }

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows || [];
    return (rows || []).filter((row) =>
      [row.IUIID, row.IUIIDOff, row.Indication, cleanRichHtmlText(row.IUIOPostTreat), cleanRichHtmlText(row.IUIOAdvice)]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [rows, query]);

  const lockedCount = (rows || []).filter((row) => asBool(row.IsLock)).length;
  const anyLocked = lockedCount > 0;
  const latestDate = rows?.[0]?.IUIODateOfCreation as string | undefined;

  return (
    <PatientRequired>
      <div className="space-y-2">
        {/* Compact Header Card */}
        <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-600 to-ferti-purple text-white">
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" />
                  <rect x="9" y="3" width="6" height="4" rx="1" />
                  <path d="M9 12h6M9 16h4" />
                </svg>
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-base font-bold text-slate-900">IUI Cycles &amp; Records</h1>
                  <span className="rounded-full bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                    {patientName}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <Link
                href="/reports/andrology/iui"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                IUI Reports
              </Link>
              <Link
                href="/iui/new"
                className="inline-flex items-center gap-1 rounded-lg bg-gradient-to-r from-indigo-600 to-ferti-purple px-3 py-1.5 text-xs font-bold text-white shadow-2xs hover:opacity-95"
              >
                + New IUI Cycle
              </Link>
            </div>
          </div>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-slate-600">
                Total: <strong className="text-slate-900">{rows.length}</strong>
              </span>
              <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-slate-600">
                Latest: <strong className="text-slate-900">{formatDate(latestDate)}</strong>
              </span>
              {anyLocked && (
                <span className="rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 font-semibold text-amber-800">
                  {lockedCount} Locked
                </span>
              )}
            </div>

            {rows.length > 0 && (
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter ID, cycle, indication…"
                className="h-7 w-full sm:w-56 rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none"
              />
            )}
          </div>
        </div>

        <ModuleAlerts error={error} success={success} />

        {/* Table Card */}
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-card">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-500">
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
              Loading IUI records…
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead className="border-b border-slate-200 bg-slate-50/90 text-left text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3">IUI Id</th>
                    <th className="px-3 py-3">Cycle No</th>
                    <th className="px-3 py-3">IUI Date</th>
                    <th className="px-3 py-3">Indication</th>
                    <th className="px-3 py-3">Post Treatment</th>
                    <th className="px-3 py-3">Advice</th>
                    <th className="px-3 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRows.map((row) => {
                    const iuiOId = Number(row.IUIOID ?? 0);
                    const locked = asBool(row.IsLock);
                    const postTreatText = cleanRichHtmlText(row.IUIOPostTreat);
                    const adviceText = cleanRichHtmlText(row.IUIOAdvice);
                    return (
                      <tr
                        key={`${row.IUIID}-${iuiOId}`}
                        className="group transition hover:bg-indigo-50/35"
                      >
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => router.push(`/iui/${encodeURIComponent(row.IUIID)}?iuiOId=${iuiOId}`)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-50 px-2.5 py-1 font-mono text-xs font-bold text-indigo-700 border border-indigo-200/80 hover:bg-indigo-100"
                          >
                            {row.IUIID}
                          </button>
                        </td>
                        <td className="px-3 py-3 font-medium text-slate-700">
                          {row.IUIIDOff ? (
                            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
                              #{row.IUIIDOff}
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap text-xs font-medium text-slate-700">
                          {formatDate(row.IUIODateOfCreation as string | undefined)}
                        </td>
                        <td className="px-3 py-3">
                          {row.Indication ? (
                            <span className="inline-flex rounded-full bg-teal-50 border border-teal-200 px-2.5 py-0.5 text-[11px] font-semibold text-teal-800">
                              {row.Indication}
                            </span>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                        <td className="max-w-xs whitespace-pre-line px-3 py-3 text-xs text-slate-600">
                          {postTreatText || <span className="text-slate-400">—</span>}
                        </td>
                        <td className="max-w-xs whitespace-pre-line px-3 py-3 text-xs text-slate-600">
                          {adviceText || <span className="text-slate-400">—</span>}
                        </td>
                        <td className="px-3 py-3">
                          {locked ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                              <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                              Locked
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                              Open
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => router.push(`/iui/${encodeURIComponent(row.IUIID)}?iuiOId=${iuiOId}`)}
                              className="rounded-lg bg-indigo-600 px-2.5 py-1 text-xs font-semibold text-white shadow-2xs transition hover:bg-indigo-700"
                            >
                              Open
                            </button>
                            {locked && (
                              <button
                                type="button"
                                onClick={() => void handleUnlock(row)}
                                className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 transition hover:bg-amber-100"
                              >
                                Unlock
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                router.push(`/iui/${encodeURIComponent(row.IUIID)}?iuiOId=${iuiOId}&mode=delete`)
                              }
                              className="rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-xs font-semibold text-rose-600 transition hover:bg-rose-50"
                            >
                              Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {!loading && filteredRows.length === 0 && (
                    <tr>
                      <td colSpan={8} className="px-4 py-12 text-center">
                        <div className="mx-auto max-w-sm space-y-2">
                          <p className="text-sm font-semibold text-slate-700">
                            {query ? 'No matching IUI records' : 'No IUI records yet'}
                          </p>
                          <p className="text-xs text-slate-500">
                            {query
                              ? 'Try clearing your filter query.'
                              : 'Create a new IUI cycle to record uterus/ovary findings, follicular scans, and semen analysis.'}
                          </p>
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </PatientRequired>
  );
}
