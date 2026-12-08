'use client';

import type { ReactNode } from 'react';
import type { ReportRow } from '@/lib/types/reports';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function val(row: ReportRow | undefined, ...keys: string[]): string {
  if (!row) return '';
  const lookup = new Map(Object.keys(row).map((key) => [key.toLowerCase(), key]));
  for (const key of keys) {
    const actual = lookup.get(key.toLowerCase());
    if (actual === undefined) continue;
    const value = row[actual];
    if (value === undefined || value === null || value === '') continue;
    return String(value);
  }
  return '';
}

export function prettyDate(value: unknown): string {
  if (value === undefined || value === null || value === '') return '';
  if (typeof value === 'string' && /^\d{2}-[A-Za-z]{3}-\d{2,4}$/.test(value.trim())) return value.trim();
  const date = value instanceof Date ? value : new Date(String(value));
  if (Number.isNaN(date.getTime())) return String(value);
  return `${String(date.getDate()).padStart(2, '0')}-${MONTHS[date.getMonth()]}-${String(date.getFullYear()).slice(-2)}`;
}

export function num(row: ReportRow | undefined, ...keys: string[]): string {
  const text = val(row, ...keys).trim();
  return text === '' ? '0' : text;
}

export function fieldDate(row: ReportRow | undefined, ...keys: string[]): string {
  if (!row) return '';
  const lookup = new Map(Object.keys(row).map((key) => [key.toLowerCase(), key]));
  for (const key of keys) {
    const actual = lookup.get(key.toLowerCase());
    if (actual === undefined) continue;
    const value = row[actual];
    if (value === undefined || value === null || value === '') continue;
    return prettyDate(value);
  }
  return '';
}

export function dash(text: string): string {
  return text.trim() ? text : '—';
}

export function TypePills({
  options,
  labels,
  selectedIndex,
  onChange,
}: {
  options: readonly string[];
  labels?: Record<string, string>;
  selectedIndex: number;
  onChange?: (index: number) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[12px]">
      {options.map((option, index) => {
        const displayText = labels?.[option] ?? option;
        return (
          <label key={option} className="flex items-center gap-1.5 cursor-pointer select-none">
            <input
              type="radio"
              name="artCycleTypeRadio"
              checked={selectedIndex === index}
              onChange={() => onChange?.(index)}
              className="accent-[#123E73] cursor-pointer"
            />
            <span
              className={
                selectedIndex === index
                  ? 'font-bold text-slate-900 underline decoration-[#123E73] decoration-2 underline-offset-2'
                  : 'text-slate-600 hover:text-slate-900'
              }
            >
              {displayText}
            </span>
          </label>
        );
      })}
    </div>
  );
}

export function Kv({ label, value, className = '' }: { label: string; value: string; className?: string }) {
  return (
    <span className={className}>
      <b>{label}</b> {value || ''}
    </span>
  );
}

export function SmartViewer({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="overflow-hidden rounded border border-slate-400 bg-[#ece9d8] shadow-sm print:border-0 print:bg-white print:shadow-none">
      <div className="border-b border-slate-300 bg-[#f3f2ea] px-3 py-1.5 text-center text-[15px] font-bold">{title}</div>
      <div className="max-h-[72vh] overflow-auto bg-white p-4 font-[Times_New_Roman,Times,serif] text-[13px] leading-5 text-black print:max-h-none">
        {children}
      </div>
    </div>
  );
}

export function HormoneAssays({ row }: { row: ReportRow | undefined }) {
  const cols = [
    {
      date: fieldDate(row, 'pinkdate'),
      e2: val(row, 'pinkE2'),
      thirdLabel: 'LH',
      thirdValue: val(row, 'pinkLH'),
      thirdUnit: 'IU/ml',
    },
    {
      date: fieldDate(row, 'yellodate'),
      e2: val(row, 'yellowE2'),
      thirdLabel: 'Prolactin',
      thirdValue: val(row, 'yellowProlactin'),
      thirdUnit: 'ng/ml',
    },
    {
      date: fieldDate(row, 'Greendate'),
      e2: val(row, 'GreenE2'),
      thirdLabel: 'Progesterone',
      thirdValue: val(row, 'GreenProlactin'),
      thirdUnit: 'ng/ml',
    },
  ];
  return (
    <div className="grid grid-cols-3 gap-2 text-[12px]">
      {cols.map((col, index) => (
        <div key={index} className="rounded-lg border border-slate-200 bg-slate-50 p-2">
          <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Date: {dash(col.date)}</div>
          <div className="mt-1 font-semibold text-slate-800">E2: {dash(col.e2)} pg/ml</div>
          <div className="text-slate-700">
            {col.thirdLabel}: {dash(col.thirdValue)} {col.thirdUnit}
          </div>
        </div>
      ))}
    </div>
  );
}

export function GameteTable({ row }: { row: ReportRow | undefined }) {
  const lines: Array<[string, string, string]> = [
    ['Oocytes Aspirated', 'RIVF', 'RICSI'],
    ['Metaphase II', 'IVFMPhaseII', 'ICSIMPhaseII'],
    ['Oocytes Fertilised', 'IVF2PN', 'ICSI2PN'],
    ['Embryos Cleaved', 'IVFICleaved', 'ICSICleaved'],
    ['Embryos Transferred', 'IVFTransfer', 'ICSTransfer'],
    ['Embryos Frozen', 'IVFFroze', 'ICSFroze'],
    ['Blastocyst Transferred', 'BTIVFTransfer', 'BTICSTransfer'],
    ['Blastocyst Frozen', 'BTIVFFroze', 'BTICSFroze'],
  ];
  return (
    <table className="w-full border-collapse text-[11px]">
      <thead>
        <tr className="bg-[#123E73] text-white">
          <th className="px-2 py-2 text-left font-bold" />
          <th className="px-2 py-2 font-bold">IVF</th>
          <th className="px-2 py-2 font-bold">ICSI</th>
        </tr>
      </thead>
      <tbody>
        {lines.map(([label, ivf, icsi], index) => (
          <tr key={label} className={index % 2 ? 'bg-slate-50' : 'bg-white'}>
            <td className="border border-slate-200 px-2 py-1.5 font-semibold text-slate-700">{label}</td>
            <td className="border border-slate-200 px-2 py-1.5 text-center font-bold text-slate-900">{num(row, ivf)}</td>
            <td className="border border-slate-200 px-2 py-1.5 text-center font-bold text-slate-900">{num(row, icsi)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function TransferTable({ title, rows }: { title: string; rows: ReportRow[] }) {
  return (
    <div>
      {title ? <div className="mb-1 text-[11px] font-bold uppercase tracking-wide text-slate-500">{title}</div> : null}
      <table className="w-full border-collapse text-[11px]">
        <thead>
          <tr className="bg-[#123E73] text-white">
            {['No.', 'Source', 'Cellar Stage', 'Grade', 'Remarks'].map((h) => (
              <th key={h} className="px-2 py-2 text-left font-bold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td className="border border-slate-200 px-2 py-2 text-center text-slate-400" colSpan={5}>
                No records
              </td>
            </tr>
          ) : (
            rows.map((row, index) => (
              <tr key={index} className={index % 2 ? 'bg-slate-50' : 'bg-white'}>
                <td className="border border-slate-200 px-2 py-1.5">{index + 1}</td>
                <td className="border border-slate-200 px-2 py-1.5">{dash(val(row, 'ETEDSource'))}</td>
                <td className="border border-slate-200 px-2 py-1.5">{dash(val(row, 'celler'))}</td>
                <td className="border border-slate-200 px-2 py-1.5">{dash(val(row, 'Grade'))}</td>
                <td className="border border-slate-200 px-2 py-1.5">{dash(val(row, 'Remark', 'Remarks'))}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

export function ReportToolbar({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children?: ReactNode;
}) {
  return (
    <div className="print:hidden mb-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#0b4a8b]">Clinical report</p>
          <h1 className="mt-0.5 text-xl font-bold text-slate-900">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          className="rounded-lg bg-[#0b4a8b] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#093a6e]"
        >
          Print
        </button>
      </div>
      {children && <div className="mt-4 flex flex-wrap items-end gap-4">{children}</div>}
    </div>
  );
}

export function ReportPaper({
  clinicName,
  clinicLine,
  reportTitle,
  children,
}: {
  clinicName: string;
  clinicLine?: string;
  reportTitle: string;
  children: ReactNode;
}) {
  return (
    <article className="mx-auto max-w-[820px] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm print:max-w-none print:rounded-none print:border-0 print:shadow-none">
      <header className="border-b border-slate-200 bg-slate-50 px-6 py-5 text-center">
        <div className="text-lg font-black tracking-wide text-[#0b4a8b]">{clinicName}</div>
        {clinicLine && <div className="mt-1 text-[11px] text-slate-500">{clinicLine}</div>}
        <div className="mt-3 text-sm font-bold uppercase tracking-[0.14em] text-slate-800">{reportTitle}</div>
      </header>
      <div className="px-6 py-5 space-y-5 text-[13px] text-slate-800">{children}</div>
    </article>
  );
}

export function IdentityGrid({ items }: { items: Array<{ label: string; value: string }> }) {
  return (
    <div className="grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-3">
      {items.map((item) => (
        <div key={item.label}>
          <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{item.label}</div>
          <div className="font-semibold text-slate-900">{dash(item.value)}</div>
        </div>
      ))}
    </div>
  );
}

export function ReportBlock({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-2 border-b border-slate-200 pb-1 text-[11px] font-bold uppercase tracking-[0.12em] text-[#0b4a8b]">
        {title}
      </h2>
      {children}
    </section>
  );
}

export function FieldLine({ label, value }: { label: string; value: string }) {
  return (
    <p className="text-[13px] leading-6">
      <span className="font-semibold text-slate-700">{label}</span>{' '}
      <span className="text-slate-800">{dash(value)}</span>
    </p>
  );
}

export function KpiRow({ items }: { items: Array<{ label: string; value: string }> }) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {items.map((item) => (
        <div key={item.label} className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
          <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{item.label}</div>
          <div className="mt-0.5 text-lg font-bold text-slate-900">{dash(item.value)}</div>
        </div>
      ))}
    </div>
  );
}

export function ClinicalTable({
  columns,
  rows,
}: {
  columns: Array<{ key: string; label: string; date?: boolean }>;
  rows: ReportRow[];
}) {
  if (!rows.length) return null;
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200">
      <table className="min-w-full text-left text-[12px]">
        <thead className="bg-slate-50 text-[10px] font-bold uppercase tracking-wide text-slate-500">
          <tr>
            {columns.map((col) => (
              <th key={col.key} className="whitespace-nowrap px-3 py-2">
                {col.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index} className="border-t border-slate-100">
              {columns.map((col) => (
                <td key={col.key} className="whitespace-nowrap px-3 py-2 text-slate-800">
                  {dash(col.date ? fieldDate(row, col.key) : val(row, col.key))}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function HtmlNote({ html }: { html: string }) {
  const clean = html.replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '').trim();
  if (!clean) return <p className="text-slate-400">—</p>;
  return (
    <div
      className="text-[13px] leading-6 text-slate-800 [&_p]:my-0.5 [&_br]:leading-5"
      dangerouslySetInnerHTML={{ __html: clean }}
    />
  );
}

export function ReportSelect({
  label,
  value,
  onChange,
  placeholder,
  options,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  options: Array<{ id: string; label: string }>;
  disabled?: boolean;
}) {
  return (
    <label className="flex min-w-[240px] flex-col gap-1 text-[11px] font-semibold text-slate-500">
      {label}
      <select
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800"
      >
        <option value="0">{placeholder}</option>
        {options.map((opt) => (
          <option key={opt.id} value={opt.id}>
            {opt.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function ReportOptionPills({
  label,
  options,
  selectedIndex,
  onChange,
}: {
  label: string;
  options: Array<{ key: string; label: string; title?: string }>;
  selectedIndex: number;
  onChange?: (index: number) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="mr-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">{label}</span>
      {options.map((option, index) => {
        const active = selectedIndex === index;
        const interactive = typeof onChange === 'function';
        return (
          <button
            key={option.key}
            type="button"
            title={option.title ?? option.label}
            disabled={!interactive}
            onClick={() => onChange?.(index)}
            className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
              active
                ? 'bg-[#6345A6] text-white shadow-sm'
                : interactive
                  ? 'border border-slate-200 bg-white text-slate-600 hover:border-purple-200 hover:bg-purple-50 hover:text-[#6345A6]'
                  : 'border border-slate-200 bg-white/70 text-slate-400 cursor-default'
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/** Shared modern selection bar used by ART Cycle and IUI / HSA reports. */
export function ReportSelectionBar({
  label,
  selectAriaLabel,
  value,
  onChange,
  placeholder,
  options,
  disabled,
  printDisabled,
  onPrint,
  bottomLeft,
  bottomRight,
}: {
  label: string;
  selectAriaLabel?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  options: Array<{ id: string; label: string }>;
  disabled?: boolean;
  printDisabled?: boolean;
  onPrint?: () => void;
  bottomLeft?: ReactNode;
  bottomRight?: ReactNode;
}) {
  const currentIndex = options.findIndex((opt) => opt.id === value);

  function stepOption(delta: -1 | 1) {
    if (!options.length || currentIndex < 0) return;
    const nextIndex = currentIndex + delta;
    if (nextIndex >= 0 && nextIndex < options.length) {
      onChange(options[nextIndex].id);
    }
  }

  return (
    <div className="print:hidden mb-4 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{label}</span>
            {options.length > 0 && currentIndex >= 0 && (
              <span className="rounded-full border border-purple-200 bg-purple-50 px-2 py-0.5 text-[11px] font-bold text-[#6345A6]">
                {currentIndex + 1} / {options.length}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => stepOption(-1)}
              disabled={disabled || currentIndex <= 0}
              title={`Previous ${label}`}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
              </svg>
            </button>

            <div className="relative">
              <select
                aria-label={selectAriaLabel ?? `Select ${label}`}
                value={value}
                disabled={disabled}
                onChange={(e) => onChange(e.target.value)}
                className="h-9 min-w-[240px] sm:min-w-[340px] appearance-none rounded-xl border border-slate-200 bg-slate-50/70 pl-3.5 pr-9 text-sm font-semibold text-slate-800 transition focus:border-[#6345A6] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#6345A6]/15 disabled:opacity-60"
              >
                <option value="0">{placeholder}</option>
                {options.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <svg
                className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
              </svg>
            </div>

            <button
              type="button"
              onClick={() => stepOption(1)}
              disabled={disabled || currentIndex < 0 || currentIndex >= options.length - 1}
              title={`Next ${label}`}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
              </svg>
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={onPrint ?? (() => window.print())}
          disabled={printDisabled}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#123E73] px-4 text-xs font-bold text-white shadow-sm transition hover:bg-[#0d2e56] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
          </svg>
          Print Report
        </button>
      </div>

      {(bottomLeft || bottomRight) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/70 px-4 py-2.5 sm:px-5">
          <div>{bottomLeft}</div>
          {bottomRight && <div>{bottomRight}</div>}
        </div>
      )}
    </div>
  );
}
