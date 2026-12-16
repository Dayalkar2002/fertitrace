'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { ModuleAlerts, ModuleCard, PatientRequired, usePatientIds } from '@/components/clinical/clinical-shared';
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

  const anyLocked = rows.some((row) => asBool(row.IsLock));

  return (
    <PatientRequired>
      <ModuleCard title="IUI List of Patient">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-slate-600">
            Patient: <span className="font-semibold text-slate-800">{patientName}</span>
          </p>
          <div className="flex items-center gap-2">
            <Link
              href="/reports/andrology/iui"
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              IUI Reports
            </Link>
            <Link
              href="/iui/new"
              className="rounded-lg bg-brand-primary px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark"
            >
              + Add New
            </Link>
          </div>
        </div>

        <ModuleAlerts error={error} success={success} />

        {loading ? (
          <p className="text-sm text-slate-500">Loading IUI records…</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="min-w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2">Action</th>
                  <th className="px-3 py-2">IUI Id</th>
                  <th className="px-3 py-2">Cycle No</th>
                  <th className="px-3 py-2">IUI Indication</th>
                  <th className="px-3 py-2">IUI Date</th>
                  <th className="px-3 py-2">Post Treatment</th>
                  <th className="px-3 py-2">Advice</th>
                  <th className="px-3 py-2">Delete</th>
                  {anyLocked && <th className="px-3 py-2">Unlock</th>}
                </tr>
              </thead>
              <tbody>
                {(rows || []).map((row) => {
                  const iuiOId = Number(row.IUIOID ?? 0);
                  const locked = asBool(row.IsLock);
                  const postTreatText = cleanRichHtmlText(row.IUIOPostTreat);
                  const adviceText = cleanRichHtmlText(row.IUIOAdvice);
                  return (
                    <tr key={`${row.IUIID}-${iuiOId}`} className="border-t border-slate-100 hover:bg-slate-50/70">
                      <td className="px-3 py-2">
                        <button
                          type="button"
                          onClick={() => router.push(`/iui/${encodeURIComponent(row.IUIID)}?iuiOId=${iuiOId}`)}
                          className="font-semibold text-brand-primary hover:underline"
                        >
                          Select
                        </button>
                      </td>
                      <td className="px-3 py-2 font-mono font-semibold text-slate-800">{row.IUIID}</td>
                      <td className="px-3 py-2">{row.IUIIDOff || '—'}</td>
                      <td className="px-3 py-2">{row.Indication || '—'}</td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        {formatDate(row.IUIODateOfCreation as string | undefined)}
                      </td>
                      <td className="max-w-xs whitespace-pre-line px-3 py-2 text-xs text-slate-700">
                        {postTreatText || '—'}
                      </td>
                      <td className="max-w-xs whitespace-pre-line px-3 py-2 text-xs text-slate-700">
                        {adviceText || '—'}
                      </td>
                      <td className="px-3 py-2">
                        <button
                          type="button"
                          onClick={() =>
                            router.push(`/iui/${encodeURIComponent(row.IUIID)}?iuiOId=${iuiOId}&mode=delete`)
                          }
                          className="font-semibold text-red-600 hover:underline"
                        >
                          Delete
                        </button>
                      </td>
                      {anyLocked && (
                        <td className="px-3 py-2">
                          {locked ? (
                            <button
                              type="button"
                              onClick={() => void handleUnlock(row)}
                              className="font-semibold text-amber-700 hover:underline"
                            >
                              Unlock
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
                {!loading && (!rows || rows.length === 0) && (
                  <tr>
                    <td colSpan={anyLocked ? 9 : 8} className="px-3 py-6 text-center text-slate-500">
                      No IUI records found for this patient.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </ModuleCard>
    </PatientRequired>
  );
}
