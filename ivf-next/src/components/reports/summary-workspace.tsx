'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { apiFetch } from '@/lib/api';

export interface SummaryProcedure {
  key: string;
  label: string;
  description?: string;
}

export interface SummarySelectOption {
  id: string;
  label: string;
  badge?: string;
  title?: string;
  subtitle?: string;
  meta?: string;
}

const PROCEDURE_PILLS: Record<string, string> = {
  'OP+ET': 'bg-[#2563EB] text-white',
  FET: 'bg-[#059669] text-white',
  OF: 'bg-[#0891B2] text-white',
  THO: 'bg-[#D97706] text-white',
  ER: 'bg-[#4F46E5] text-white',
  OD: 'bg-[#0284C7] text-white',
  OR: 'bg-[#7C3AED] text-white',
};

function SolidActionButton({
  label,
  className,
  disabled,
  onClick,
}: {
  label: string;
  className: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`h-8 shrink-0 rounded-md px-3 text-[11.5px] font-bold text-white shadow-sm transition hover:brightness-110 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-45 ${className}`}
    >
      {label}
    </button>
  );
}

function RecordSelector({
  label,
  value,
  options,
  disabled,
  onSelect,
}: {
  label: string;
  value: string;
  options: SummarySelectOption[];
  disabled?: boolean;
  onSelect: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);

  const selected = useMemo(
    () => options.find((opt) => opt.id === value) || null,
    [options, value]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((opt) =>
      [opt.badge, opt.title, opt.subtitle, opt.meta, opt.label]
        .filter(Boolean)
        .some((field) => String(field).toLowerCase().includes(q))
    );
  }, [options, query]);

  useEffect(() => {
    if (!open) return;
    function onDocClick(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const cleanLabel = label.replace(/[:\s]+$/, '');

  return (
    <div ref={rootRef} className="relative flex min-w-[260px] flex-1 items-center gap-2 max-w-[460px]">
      <span className="shrink-0 text-[11px] font-extrabold uppercase tracking-wide text-slate-500">
        {cleanLabel}:
      </span>

      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          setQuery('');
          setOpen((v) => !v);
        }}
        className="flex h-8 min-w-0 flex-1 items-center justify-between gap-2 rounded-lg border border-slate-300 bg-slate-50/70 px-2.5 text-left transition hover:border-[#4F46E5]/50 hover:bg-white focus:border-[#4F46E5] focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/15 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {disabled ? (
          <span className="text-xs font-medium text-slate-400">Loading {cleanLabel.toLowerCase()}…</span>
        ) : selected ? (
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            {selected.badge && (
              <span className="shrink-0 rounded bg-[#123E73] px-1.5 py-0.5 font-mono text-[10.5px] font-bold text-white">
                {selected.badge}
              </span>
            )}
            <span className="truncate text-xs font-bold text-slate-800">
              {selected.title || selected.label}
            </span>
            {selected.meta && (
              <span className="ml-auto hidden shrink-0 text-[10.5px] font-semibold text-slate-500 sm:inline">
                {selected.meta}
              </span>
            )}
          </div>
        ) : (
          <span className="text-xs font-semibold text-slate-400">Select {cleanLabel}</span>
        )}
        <svg
          className={`h-3.5 w-3.5 shrink-0 text-slate-500 transition ${open ? 'rotate-180 text-[#4F46E5]' : ''}`}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2}
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {open && (
        <div className="absolute left-0 right-0 top-[calc(100%+5px)] z-50 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl ring-1 ring-slate-900/5">
          {options.length > 4 && (
            <div className="border-b border-slate-100 bg-slate-50/80 p-2">
              <div className="relative">
                <svg
                  className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35M10.5 18a7.5 7.5 0 100-15 7.5 7.5 0 000 15z" />
                </svg>
                <input
                  type="text"
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={`Search ${cleanLabel.toLowerCase()} by ID, type, or date…`}
                  className="h-8 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3 text-xs text-slate-700 placeholder:text-slate-400 focus:border-[#4F46E5] focus:outline-none"
                />
              </div>
            </div>
          )}

          <div className="max-h-72 overflow-y-auto p-1.5">
            {filtered.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-slate-400">
                No matching {cleanLabel.toLowerCase()} records
              </div>
            ) : (
              filtered.map((opt) => {
                const isSelected = opt.id === value;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      onSelect(opt.id);
                      setOpen(false);
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition ${
                      isSelected
                        ? 'bg-[#4F46E5]/10 text-[#123E73]'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {opt.badge && (
                      <span
                        className={`shrink-0 rounded px-2 py-0.5 font-mono text-[11px] font-bold ${
                          isSelected
                            ? 'bg-[#4F46E5] text-white'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {opt.badge}
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-bold text-slate-900">
                        {opt.title || opt.label}
                      </div>
                      {opt.subtitle && (
                        <div className="truncate text-[10.5px] font-medium text-slate-500">
                          {opt.subtitle}
                        </div>
                      )}
                    </div>
                    {opt.meta && (
                      <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                        {opt.meta}
                      </span>
                    )}
                    {isSelected && (
                      <svg
                        className="h-4 w-4 shrink-0 text-[#4F46E5]"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth={2.5}
                      >
                        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                      </svg>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Compact full-width summary command bar using SMART-aligned solid action colors,
 * searchable cycle/IUI dropdown, segmented report views, procedure pills, and
 * full-width on-screen reading layout (while Print & Preview stay A4 letterhead).
 */
export function SummaryWorkspace({
  title,
  token,
  patId,
  patName,
  lockId,
  selectLabel,
  selectValue,
  onSelect,
  options,
  selectDisabled,
  ready,
  procedures,
  procedureIndex,
  onProcedure,
  reportViews,
  reportView,
  onReportView,
  children,
}: {
  title: string;
  token?: string | null;
  patId: number;
  patName: string;
  lockId: string;
  selectLabel: string;
  selectValue: string;
  onSelect: (value: string) => void;
  options: SummarySelectOption[];
  selectDisabled?: boolean;
  ready: boolean;
  procedures?: SummaryProcedure[];
  procedureIndex?: number;
  onProcedure?: (index: number) => void;
  reportViews?: Array<{ id: string; label: string; enabled: boolean }>;
  reportView?: string;
  onReportView?: (id: string) => void;
  children: ReactNode;
}) {
  const router = useRouter();
  const [preview, setPreview] = useState(false);
  const [commOpen, setCommOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [noteTone, setNoteTone] = useState<'ok' | 'err'>('ok');
  const [showLetterheadGuides, setShowLetterheadGuides] = useState(false);

  function reportPages(): HTMLElement[] {
    const pages = Array.from(document.querySelectorAll<HTMLElement>('.summary-sheet-page'));
    if (pages.length > 0) return pages;
    const single = document.getElementById('summary-sheet');
    return single ? [single] : [];
  }

  function openPrintFrame(autoPrint: boolean) {
    const sources = reportPages();
    if (sources.length === 0) {
      setNoteTone('err');
      setNote('Select a record first. The report sheet is not on the page yet.');
      return;
    }
    const frame = document.createElement('iframe');
    frame.setAttribute('title', autoPrint ? 'Print report' : 'Report preview');
    frame.style.cssText = autoPrint
      ? 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'
      : 'width:100%;height:100%;border:0;background:#fff';
    const mount = autoPrint ? document.body : document.getElementById('summary-preview-frame');
    if (!mount) {
      setNoteTone('err');
      setNote('Preview could not open. Try Print.');
      return;
    }
    mount.appendChild(frame);
    const doc = frame.contentDocument;
    const win = frame.contentWindow;
    if (!doc || !win) {
      setNoteTone('err');
      setNote('The browser blocked the report window.');
      return;
    }
    const styles = Array.from(document.querySelectorAll('link[rel="stylesheet"], style'))
      .map((node) => node.outerHTML)
      .join('');
    const fileName = `${title} ${patName || ''} ${lockId || ''}`.replace(/\s+/g, ' ').trim();
    const pagesHtml = sources.map((node) => `<div class="sheet-page">${node.outerHTML}</div>`).join('');
    doc.open();
    doc.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${fileName}</title>${styles}
      <style>
        @page { size: A4 portrait; margin: 3in 12mm 1in 12mm; }
        html, body { margin: 0; background: #e8eef5; }
        .sheet-page { width: 210mm; min-height: 297mm; margin: 12px auto; padding: 3in 12mm 1in; background: #fff; box-shadow: 0 8px 24px rgba(15,23,42,.12); box-sizing: border-box; }
        @media print {
          html, body { background: #fff; }
          .sheet-page { width: auto; min-height: 0; margin: 0; padding: 0; box-shadow: none; page-break-after: always; break-after: page; }
          .sheet-page:last-child { page-break-after: auto; break-after: auto; }
        }
      </style></head><body>${pagesHtml}</body></html>`);
    doc.close();
    if (autoPrint) {
      setTimeout(() => {
        win.focus();
        win.print();
        setTimeout(() => frame.remove(), 1200);
      }, 250);
    }
  }

  function printReport() {
    setNote('');
    openPrintFrame(true);
  }

  async function lockCycle() {
    if (!token || !lockId || !patId) return;
    setBusy(true);
    setNote('');
    try {
      const res = await apiFetch<{ success: boolean; message?: string }>(
        '/reports/lock',
        { method: 'POST', body: JSON.stringify({ patId, cycId: lockId }) },
        token
      );
      setNoteTone('ok');
      setNote(res.message || `Record ${lockId} locked.`);
    } catch (err) {
      setNoteTone('err');
      setNote(err instanceof Error ? err.message : 'Lock failed.');
    } finally {
      setBusy(false);
    }
  }

  function showPreview() {
    if (reportPages().length === 0) {
      setNoteTone('err');
      setNote('Select a record first. The report sheet is not on the page yet.');
      return;
    }
    setPreview(true);
  }

  useEffect(() => {
    if (!preview) return;
    const mount = document.getElementById('summary-preview-frame');
    const sources = reportPages();
    if (!mount || sources.length === 0) return;
    mount.replaceChildren();
    const frame = document.createElement('iframe');
    frame.title = 'Report preview';
    frame.style.cssText = 'width:100%;height:100%;border:0;background:#fff';
    mount.appendChild(frame);
    const doc = frame.contentDocument;
    if (!doc) return;
    const styles = Array.from(document.querySelectorAll('link[rel="stylesheet"], style'))
      .map((node) => node.outerHTML)
      .join('');
    const pagesHtml = sources.map((node) => `<div class="sheet-page">${node.outerHTML}</div>`).join('');
    doc.open();
    doc.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Preview</title>${styles}
      <style>
        html, body { margin: 0; background: #e8eef5; }
        .sheet-page { width: 210mm; min-height: 297mm; margin: 12px auto; padding: 3in 12mm 1in; background: #fff; box-shadow: 0 8px 24px rgba(15,23,42,.12); box-sizing: border-box; }
      </style></head><body>${pagesHtml}</body></html>`);
    doc.close();
  }, [preview]);

  return (
    <div>
      <div className="print:hidden mb-2.5 rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-card">
        {/* Compact Row 1: Cycle/IUI Selector + Action Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <RecordSelector
            label={selectLabel}
            value={selectValue}
            options={options}
            disabled={selectDisabled}
            onSelect={onSelect}
          />

          <div className="flex flex-wrap items-center gap-1.5">
            <SolidActionButton
              label={busy ? 'Locking…' : 'Lock Cycle'}
              className="bg-[#B91C1C]"
              disabled={!ready || busy}
              onClick={lockCycle}
            />
            <SolidActionButton
              label="Communication"
              className="bg-[#047857]"
              disabled={!ready}
              onClick={() => setCommOpen(true)}
            />
            <SolidActionButton
              label="Print Preview"
              className="bg-[#0F5257]"
              disabled={!ready}
              onClick={showPreview}
            />
            <SolidActionButton
              label="Print"
              className="bg-[#1D4ED8]"
              disabled={!ready}
              onClick={printReport}
            />
            <SolidActionButton
              label="Download PDF"
              className="bg-[#7C3AED]"
              disabled={!ready}
              onClick={printReport}
            />
            <button
              type="button"
              disabled={!ready}
              onClick={() => setShowLetterheadGuides((v) => !v)}
              title="Toggle 3 inch / 1 inch pre-printed letterhead guides on screen"
              className={`h-8 rounded-md border px-2 text-[11px] font-bold transition disabled:cursor-not-allowed disabled:opacity-45 ${
                showLetterheadGuides
                  ? 'border-[#4F46E5] bg-indigo-50 text-[#4F46E5]'
                  : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
              }`}
            >
              {showLetterheadGuides ? 'Full Width' : 'Letterhead'}
            </button>
          </div>
        </div>

        {/* Compact Row 2: Report View Pills + Procedure Pills */}
        {((reportViews && onReportView) || (procedures && onProcedure)) && (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 border-t border-slate-100 pt-2">
            {reportViews && onReportView && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10.5px] font-extrabold uppercase tracking-wide text-slate-500">
                  Report View:
                </span>
                {reportViews.map((view) => {
                  const active = reportView === view.id;
                  return (
                    <button
                      key={view.id}
                      type="button"
                      disabled={!view.enabled}
                      onClick={() => onReportView(view.id)}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold transition ${
                        active
                          ? 'bg-[#4F46E5] text-white shadow-sm'
                          : view.enabled
                            ? 'border border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200/70'
                            : 'cursor-not-allowed border border-slate-200/60 bg-slate-50 text-slate-400'
                      }`}
                    >
                      <span
                        className={`h-2 w-2 rounded-full border ${
                          active
                            ? 'border-white bg-white'
                            : view.enabled
                              ? 'border-slate-400 bg-white'
                              : 'border-slate-300 bg-slate-200'
                        }`}
                      />
                      {view.enabled ? view.label : `${view.label} (N/A)`}
                    </button>
                  );
                })}
              </div>
            )}

            {procedures && onProcedure && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10.5px] font-extrabold uppercase tracking-wide text-slate-500">
                  Procedure:
                </span>
                {procedures.map((proc, index) => {
                  const active = procedureIndex === index;
                  const pillColor = PROCEDURE_PILLS[proc.key] || 'bg-[#1D4ED8] text-white';
                  return (
                    <button
                      key={proc.key}
                      type="button"
                      title={proc.description || proc.label}
                      onClick={() => onProcedure(index)}
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold transition ${pillColor} ${
                        active
                          ? 'ring-2 ring-slate-800 ring-offset-1 shadow-sm'
                          : 'opacity-80 hover:opacity-100'
                      }`}
                    >
                      <span
                        className={`h-2 w-2 rounded-full border border-white ${
                          active ? 'bg-white' : 'bg-white/30'
                        }`}
                      />
                      {proc.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {note && (
          <div
            className={`mt-2 flex items-center justify-between rounded-lg border px-3 py-1 text-xs font-semibold ${
              noteTone === 'err'
                ? 'border-rose-200 bg-rose-50 text-rose-700'
                : 'border-emerald-200 bg-emerald-50 text-emerald-800'
            }`}
          >
            <span>{note}</span>
            <button
              type="button"
              onClick={() => setNote('')}
              className="ml-3 text-[11px] font-bold opacity-70 hover:opacity-100"
            >
              Dismiss
            </button>
          </div>
        )}
      </div>

      {preview && (
        <div
          className="fixed inset-0 z-[80] flex flex-col bg-slate-900/75 p-3 backdrop-blur-xs print:hidden"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setPreview(false);
              const mount = document.getElementById('summary-preview-frame');
              if (mount) mount.innerHTML = '';
            }
          }}
        >
          <div className="mb-2 flex items-center justify-between gap-2 text-white">
            <div>
              <span className="text-sm font-bold">A4 Letterhead Print Preview</span>
              <span className="ml-2 text-xs text-slate-300">
                Pre-printed 3 inch top &amp; 1 inch bottom margins applied
              </span>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={printReport}
                className="rounded-lg bg-[#1D4ED8] px-3.5 py-1.5 text-xs font-bold shadow-sm transition hover:bg-blue-700"
              >
                Print / Save PDF
              </button>
              <button
                type="button"
                onClick={() => {
                  setPreview(false);
                  const mount = document.getElementById('summary-preview-frame');
                  if (mount) mount.innerHTML = '';
                }}
                className="rounded-lg bg-white px-3.5 py-1.5 text-xs font-bold text-slate-800 shadow-sm transition hover:bg-slate-100"
              >
                Close
              </button>
            </div>
          </div>
          <div id="summary-preview-frame" className="min-h-0 flex-1 overflow-hidden rounded-xl bg-slate-200 shadow-2xl" />
        </div>
      )}

      {commOpen && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs print:hidden"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCommOpen(false);
          }}
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl">
            <h2 className="text-base font-bold text-slate-900">Send Report via Communication</h2>
            <p className="mt-1 text-sm text-slate-600">
              {patName || 'This patient'} · Record <span className="font-semibold text-slate-800">{lockId || 'selected'}</span> is ready to send from the Communication module.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCommOpen(false)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                Stay on Report
              </button>
              <button
                type="button"
                onClick={() => router.push('/communication')}
                className="rounded-lg bg-[#047857] px-3 py-2 text-xs font-bold text-white hover:bg-emerald-800"
              >
                Open Communication
              </button>
            </div>
          </div>
        </div>
      )}

      <div className={showLetterheadGuides ? '' : 'letterhead-compact'}>{children}</div>
    </div>
  );
}
