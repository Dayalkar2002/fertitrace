'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  emptyMonitoringChart,
  getMonitoringSheetLayout,
  IUI_STOP_REASONS,
  MON_SHEET_COLORS,
  resolveMonSheetColumnColor,
  type MonitoringChartValues,
} from '@/lib/monitoring-sheet';
import { getMonitoringSheetLabel } from '@/lib/cycle-utils';
import { useAuth } from '@/contexts/auth-context';
import { apiFetch } from '@/lib/api';

const STORAGE_PREFIX = 'fertitrace.monitoringChart';

interface CycleMonitoringChartProps {
  option: string;
  cycleId?: string;
}

export function CycleMonitoringChart({ option, cycleId }: CycleMonitoringChartProps) {
  const layout = useMemo(() => getMonitoringSheetLayout(option), [option]);
  const storageKey = `${STORAGE_PREFIX}.${cycleId || 'draft'}.${option || 'none'}`;
  const [values, setValues] = useState<MonitoringChartValues>({});

  const { token } = useAuth();
  const [dbLoaded, setDbLoaded] = useState(false);
  const [loadingDb, setLoadingDb] = useState(false);
  const [savingDb, setSavingDb] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!layout) {
      setValues({});
      return;
    }
    let cancelled = false;

    // 1. Initialise with session storage or empty template
    try {
      const raw = sessionStorage.getItem(storageKey);
      if (raw) {
        setValues(JSON.parse(raw) as MonitoringChartValues);
      } else {
        setValues(emptyMonitoringChart(layout));
      }
    } catch {
      setValues(emptyMonitoringChart(layout));
    }

    // 2. If valid cycle ID, fetch saved DB monitoring chart values
    if (cycleId && cycleId !== 'draft' && token) {
      setLoadingDb(true);
      apiFetch<{ success: boolean; data: { chartValues?: MonitoringChartValues } }>(
        `/cycles/${encodeURIComponent(cycleId)}/monitoring`,
        {},
        token
      )
        .then((res) => {
          if (!cancelled && res?.data?.chartValues) {
            const dbValues = res.data.chartValues;
            setValues((prev) => {
              const merged: MonitoringChartValues = { ...emptyMonitoringChart(layout), ...prev };
              for (const [rKey, cols] of Object.entries(dbValues)) {
                if (!merged[rKey]) merged[rKey] = {};
                for (const [cKey, v] of Object.entries(cols)) {
                  if (v !== '' && v !== null && v !== undefined) {
                    merged[rKey][cKey] = String(v);
                  }
                }
              }
              try {
                sessionStorage.setItem(storageKey, JSON.stringify(merged));
              } catch {}
              return merged;
            });
            setDbLoaded(true);
          }
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled) setLoadingDb(false);
        });
    }

    return () => {
      cancelled = true;
    };
  }, [layout, storageKey, cycleId, token]);

  useEffect(() => {
    if (!layout || !Object.keys(values).length) return;
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(values));
    } catch {
      /* ignore */
    }
  }, [layout, storageKey, values]);

  async function handleSaveChart() {
    if (!cycleId || cycleId === 'draft' || !token) return;
    setSavingDb(true);
    setToastMessage(null);
    try {
      await apiFetch(
        `/cycles/${encodeURIComponent(cycleId)}/monitoring`,
        {
          method: 'POST',
          body: JSON.stringify({ chartValues: values }),
        },
        token
      );
      setToastMessage('Chart saved successfully to cycle records.');
      setTimeout(() => setToastMessage(null), 3500);
    } catch (err) {
      setToastMessage(err instanceof Error ? err.message : 'Failed to save chart.');
      setTimeout(() => setToastMessage(null), 4000);
    } finally {
      setSavingDb(false);
    }
  }

  if (!option) {
    return (
      <section className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
        <h3 className="text-sm font-extrabold uppercase tracking-wide text-slate-800">Monitoring Chart</h3>
        <p className="mt-1 text-sm text-slate-600">
          Choose a protocol on Cycle Creation. Agonist, Antagonist, HRT, Modified Natural, or IUI Monitoring Sheet opens the matching chart there.
        </p>
      </section>
    );
  }

  if (!layout) return null;

  function updateCell(rowKey: string, colKey: string, value: string) {
    setValues((prev) => ({
      ...prev,
      [rowKey]: { ...(prev[rowKey] || {}), [colKey]: value },
    }));
  }

  const dayRowKeys =
    layout.orientation === 'day-rows'
      ? Array.from({ length: layout.dayCount || 7 }, (_, index) => `d${index + 1}`)
      : [];

  const hasGroups = layout.orientation === 'day-rows' && layout.columns.some((col) => col.group);
  const headerGroups: Array<{ label: string; span: number }> = [];
  if (hasGroups) {
    for (const col of layout.columns) {
      const last = headerGroups[headerGroups.length - 1];
      const label = col.group || '';
      if (last && last.label === label && label) last.span += 1;
      else headerGroups.push({ label, span: 1 });
    }
  }

  return (
    <section className="rounded-xl border border-stone-300 bg-white px-2.5 py-2 shadow-sm">
      {/* Compact Header Row */}
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <span className="rounded bg-[#a66c18] px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white shrink-0">
            {getMonitoringSheetLabel(option)}
          </span>
          <h3 className="text-xs sm:text-sm font-extrabold uppercase tracking-tight text-slate-800 truncate">
            {layout.title}
          </h3>
          {cycleId && cycleId !== 'draft' && (
            <span className="rounded-full bg-emerald-50 text-emerald-800 px-2 py-0.5 text-[10px] font-bold border border-emerald-300 shrink-0">
              {cycleId}
            </span>
          )}
          {loadingDb && (
            <span className="text-[10px] text-amber-700 italic animate-pulse">Loading…</span>
          )}
          {dbLoaded && !loadingDb && (
            <span className="text-[10px] text-emerald-700 font-semibold">✓ Loaded</span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {toastMessage && (
            <span className="rounded-md bg-emerald-50 border border-emerald-300 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
              {toastMessage}
            </span>
          )}
          {cycleId && cycleId !== 'draft' && token && (
            <button
              type="button"
              disabled={savingDb}
              onClick={() => void handleSaveChart()}
              className="inline-flex items-center gap-1 rounded-lg bg-[#a66c18] px-3 py-1 text-[11px] font-bold text-white shadow-sm transition hover:bg-[#855512] active:scale-95 disabled:opacity-50"
            >
              <span>{savingDb ? 'Saving…' : '💾 Save Chart'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Compact Clinical Color Legend */}
      <div className="mb-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 rounded-lg border border-stone-200 bg-stone-50/90 px-2 py-1 text-[10px]">
        <span className="font-extrabold uppercase tracking-wider text-[9px] text-stone-500 mr-0.5">
          Colors:
        </span>
        <span className="inline-flex items-center gap-1 rounded-full border border-stone-300 bg-white px-1.5 py-[2px] font-bold text-slate-800">
          <span className="h-1.5 w-1.5 rounded-full border border-slate-400 bg-white" />
          Day 0
        </span>
        <span className="inline-flex items-center gap-1 rounded-full border border-rose-300 bg-[#f8bbd0] px-1.5 py-[2px] font-bold text-[#881337]">
          <span className="h-1.5 w-1.5 rounded-full bg-[#f472b6]" />
          Day 1
        </span>
        <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-[#ffeb3b] px-1.5 py-[2px] font-bold text-[#713f12]">
          <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
          Day 6 / Antag.
        </span>
        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400 bg-[#81c784] px-1.5 py-[2px] font-bold text-[#14532d]">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-700" />
          Trigger / HCG
        </span>
        <span className="inline-flex items-center gap-1 rounded-full border border-rose-600 bg-[#ef5350] px-1.5 py-[2px] font-bold text-white">
          <span className="h-1.5 w-1.5 rounded-full bg-white" />
          OPU
        </span>
        <span className="inline-flex items-center gap-1 rounded-full border border-purple-300 bg-[#ce93d8] px-1.5 py-[2px] font-bold text-[#4a044e]">
          <span className="h-1.5 w-1.5 rounded-full bg-purple-700" />
          Prog. Conv.
        </span>
        <span className="inline-flex items-center gap-1 rounded-full border border-lime-300 bg-[#d0e4a6] px-1.5 py-[2px] font-bold text-[#2d4a12]">
          <span className="h-1.5 w-1.5 rounded-full bg-lime-700" />
          Stim Days
        </span>
        {layout.hint && (
          <span className="hidden xl:inline ml-auto truncate text-[10px] text-slate-400 max-w-[300px]" title={layout.hint}>
            {layout.hint}
          </span>
        )}
      </div>

      {/* Fit-to-Window Grid Table */}
      <div className="overflow-x-auto rounded-lg border border-stone-300">
        <table
          className={`w-full table-fixed border-collapse text-left text-[11px] ${
            layout.orientation === 'day-rows' ? 'min-w-[920px] lg:min-w-0' : 'min-w-[780px] lg:min-w-0'
          }`}
        >
          {layout.orientation === 'day-rows' ? (
            <colgroup>
              {layout.columns.map((col) => {
                const w =
                  col.key === 'date'
                    ? '12%'
                    : col.key === 'day'
                      ? '5%'
                      : col.key === 'remarks'
                        ? '15%'
                        : '8.5%';
                return <col key={col.key} style={{ width: w }} />;
              })}
            </colgroup>
          ) : (
            <colgroup>
              <col style={{ width: '132px' }} />
              {layout.columns.map((col) => (
                <col key={col.key} />
              ))}
            </colgroup>
          )}
          <thead>
            {hasGroups && (
              <tr className="bg-[#a66c18] text-white">
                {headerGroups.map((group, index) => (
                  <th
                    key={`${group.label}-${index}`}
                    colSpan={group.span}
                    className={`px-1 py-1 text-center text-[10px] font-extrabold uppercase tracking-wide text-white ${
                      group.label ? 'border-x border-b border-[#855512]' : ''
                    }`}
                  >
                    {group.label}
                  </th>
                ))}
              </tr>
            )}
            <tr>
              {layout.orientation === 'day-rows' ? null : (
                <th className="sticky left-0 z-20 border-b border-r border-[#855512] bg-[#a66c18] px-2 py-1 text-left font-bold text-white uppercase tracking-wide text-[10px]">
                  Parameter
                </th>
              )}
              {layout.columns.map((col) => {
                const colColor = resolveMonSheetColumnColor(option, col.key, values);
                const sub =
                  colColor.name !== 'Sage' &&
                  colColor.name !== 'White' &&
                  colColor.description &&
                  !colColor.description.toLowerCase().includes('saved clinical')
                    ? colColor.description
                    : '';
                return (
                  <th
                    key={col.key}
                    style={{ backgroundColor: colColor.bg, color: colColor.text }}
                    className="border-b border-r border-black/15 px-1 py-1 text-center font-bold text-[11px] leading-tight transition-colors"
                    title={sub ? `${col.label} — ${sub}` : col.label}
                  >
                    <div className="flex flex-col items-center">
                      <span className="truncate max-w-full font-extrabold">{col.label}</span>
                      {sub && (
                        <span className="truncate max-w-full text-[8.5px] font-bold uppercase tracking-tight opacity-80 leading-none mt-0.5">
                          {sub}
                        </span>
                      )}
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {layout.orientation === 'day-rows'
              ? dayRowKeys.map((rowKey, idx) => {
                  const isDay1 = idx === 0;
                  const remarksText = (values[rowKey]?.remarks || '').toLowerCase();
                  const hasHcg = remarksText.includes('hcg') || remarksText.includes('trigger');
                  const isTerminated = values.meta?.terminated === 'yes';

                  const rowColor = isTerminated
                    ? MON_SHEET_COLORS.blue
                    : hasHcg
                    ? MON_SHEET_COLORS.green
                    : isDay1
                    ? MON_SHEET_COLORS.pink
                    : MON_SHEET_COLORS.sage;

                  return (
                    <tr
                      key={rowKey}
                      style={{ backgroundColor: rowColor.bg }}
                      className="border-b border-black/10 transition-colors"
                    >
                      {layout.columns.map((col) => (
                        <td key={col.key} className="border-r border-black/10 px-0.5 py-0.5">
                          <input
                            type={col.key === 'date' ? 'date' : 'text'}
                            readOnly={col.key === 'day'}
                            value={values[rowKey]?.[col.key] ?? ''}
                            onChange={(e) => updateCell(rowKey, col.key, e.target.value)}
                            style={{ color: rowColor.text }}
                            className={`h-[26px] w-full min-w-0 rounded border border-black/15 bg-white/50 font-semibold transition read-only:bg-white/65 read-only:font-bold read-only:text-center hover:bg-white/80 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#a66c18] ${
                              col.key === 'date' ? 'px-1 text-[10.5px]' : 'px-1.5 text-[11.5px]'
                            }`}
                          />
                        </td>
                      ))}
                    </tr>
                  );
                })
              : layout.rows.map((row) => (
                  <tr key={row.key} className="border-b border-slate-200/80 last:border-b-0">
                    <th className="sticky left-0 z-10 border-r border-[#855512]/40 bg-[#a66c18] px-2 py-0.5 text-left font-semibold text-white text-[11px] leading-tight whitespace-nowrap truncate" title={row.label}>
                      {row.label}
                    </th>
                    {layout.columns.map((col) => {
                      const colColor = resolveMonSheetColumnColor(option, col.key, values);
                      return (
                        <td
                          key={col.key}
                          style={{ backgroundColor: colColor.bg }}
                          className="border-b border-r border-black/10 px-0.5 py-0.5 transition-colors last:border-r-0"
                        >
                          <input
                            type={row.kind === 'date' ? 'date' : row.kind === 'number' ? 'number' : 'text'}
                            value={values[row.key]?.[col.key] ?? ''}
                            onChange={(e) => updateCell(row.key, col.key, e.target.value)}
                            style={{ color: colColor.text }}
                            className={`h-[24px] w-full min-w-0 rounded border border-black/15 bg-white/50 font-semibold transition placeholder:text-slate-400 hover:bg-white/80 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#a66c18] ${
                              row.kind === 'date' ? 'px-1 text-[10.5px]' : 'px-1.5 text-[11.5px]'
                            }`}
                          />
                        </td>
                      );
                    })}
                  </tr>
                ))}
          </tbody>
        </table>
      </div>
      {layout.option === 'IUI' && (
        <div className="mt-2.5 grid gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 sm:grid-cols-[auto_1fr_1.5fr] sm:items-center">
          <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
            <input
              type="checkbox"
              checked={values.meta?.terminated === 'yes'}
              onChange={(e) => updateCell('meta', 'terminated', e.target.checked ? 'yes' : '')}
              className="h-3.5 w-3.5 accent-[#6345A6]"
            />
            Terminated
          </label>
          <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600">
            <span className="shrink-0">Reason</span>
            <select
              value={values.meta?.reason ?? ''}
              onChange={(e) => updateCell('meta', 'reason', e.target.value)}
              className="h-7 w-full rounded-md border border-slate-200 bg-white px-2 text-xs font-normal"
            >
              <option value="">Select</option>
              {IUI_STOP_REASONS.map((reason) => (
                <option key={reason} value={reason}>
                  {reason}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600">
            <span className="shrink-0">Note</span>
            <input
              value={values.meta?.note ?? ''}
              onChange={(e) => updateCell('meta', 'note', e.target.value)}
              className="h-7 w-full rounded-md border border-slate-200 bg-white px-2 text-xs font-normal"
            />
          </label>
        </div>
      )}
    </section>
  );
}
