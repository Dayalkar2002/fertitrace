'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { usePatient } from '@/contexts/patient-context';
import type { Patient } from '@/lib/types/patient';

const AVATAR_STYLES = [
  'bg-violet-100 text-violet-700 ring-violet-200/70',
  'bg-indigo-100 text-indigo-700 ring-indigo-200/70',
  'bg-sky-100 text-sky-700 ring-sky-200/70',
  'bg-teal-100 text-teal-700 ring-teal-200/70',
  'bg-fuchsia-100 text-fuchsia-700 ring-fuchsia-200/70',
  'bg-amber-100 text-amber-800 ring-amber-200/70',
  'bg-rose-100 text-rose-700 ring-rose-200/70',
  'bg-emerald-100 text-emerald-700 ring-emerald-200/70',
] as const;

function patientInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
  return `${parts[0].charAt(0)}${parts[parts.length - 1].charAt(0)}`.toUpperCase();
}

function avatarStyleFor(seed: string | number): string {
  const text = String(seed);
  let hash = 0;
  for (let i = 0; i < text.length; i++) {
    hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
  }
  return AVATAR_STYLES[hash % AVATAR_STYLES.length];
}

function formatAge(age: number | null | undefined): string {
  if (age === null || age === undefined || Number.isNaN(Number(age)) || Number(age) <= 0) return '';
  return `${age} yrs`;
}

interface PatientSelectModalProps {
  open: boolean;
  onClose: () => void;
}

export function PatientSelectModal({ open, onClose }: PatientSelectModalProps) {
  const {
    satellites,
    patients,
    loading,
    error,
    selectedPatient,
    selectedSatellite,
    loadSatellites,
    loadPatients,
    selectSatellite,
    selectPatient,
  } = usePatient();

  const [satelliteId, setSatelliteId] = useState('');
  const [search, setSearch] = useState('');
  const [donorOnly, setDonorOnly] = useState(false);
  const [selectedPatientId, setSelectedPatientId] = useState<number | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    void loadSatellites();
    setSelectedPatientId(selectedPatient?.id ?? null);
    setDonorOnly(false);
    const id = window.setTimeout(() => searchInputRef.current?.focus(), 60);
    return () => window.clearTimeout(id);
  }, [open, loadSatellites, selectedPatient?.id]);

  useEffect(() => {
    if (!open || satellites.length === 0) return;
    const sat = selectedSatellite ?? satellites[0];
    if (sat) {
      setSatelliteId(String(sat.id));
      selectSatellite(sat);
      void loadPatients(sat.id);
    }
  }, [open, satellites, selectedSatellite, selectSatellite, loadPatients]);

  const donorCount = useMemo(
    () => patients.filter((p) => Boolean(p.isOocyteDonor)).length,
    [patients]
  );

  const filteredPatients = useMemo(() => {
    const q = search.trim().toLowerCase();
    return patients.filter((p: Patient) => {
      if (donorOnly && !p.isOocyteDonor) return false;
      if (!q) return true;
      const haystack = [p.name, p.uhid, p.partner, p.aadhar, p.category, p.mobile, String(p.id)]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [patients, search, donorOnly]);

  const highlightedPatient = useMemo(
    () =>
      filteredPatients.find((p) => p.id === selectedPatientId) ??
      patients.find((p) => p.id === selectedPatientId) ??
      null,
    [filteredPatients, patients, selectedPatientId]
  );

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (!filteredPatients.length) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const curIdx = filteredPatients.findIndex((p) => p.id === selectedPatientId);
        const nextIdx =
          e.key === 'ArrowDown'
            ? curIdx < 0
              ? 0
              : Math.min(curIdx + 1, filteredPatients.length - 1)
            : curIdx < 0
              ? filteredPatients.length - 1
              : Math.max(curIdx - 1, 0);
        const next = filteredPatients[nextIdx];
        if (next) {
          setSelectedPatientId(next.id);
          const el = listRef.current?.querySelector(`[data-patient-id="${next.id}"]`);
          el?.scrollIntoView({ block: 'nearest' });
        }
      } else if (e.key === 'Enter') {
        const target = e.target as HTMLElement | null;
        if (target?.tagName === 'SELECT') return;
        const patient = filteredPatients.find((p) => p.id === selectedPatientId);
        if (patient) {
          e.preventDefault();
          selectPatient(patient);
          onClose();
        }
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, filteredPatients, selectedPatientId, selectPatient, onClose]);

  if (!open) return null;

  function handleSatelliteChange(id: string) {
    setSatelliteId(id);
    setSelectedPatientId(null);
    setDonorOnly(false);
    const sat = satellites.find((s) => s.id === Number(id));
    if (sat) {
      selectSatellite(sat);
      void loadPatients(sat.id);
    } else {
      setSearch('');
    }
  }

  function confirmSelection() {
    if (!highlightedPatient) return;
    selectPatient(highlightedPatient);
    onClose();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-3 sm:p-5 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="patient-select-title"
    >
      <div
        className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-[0_24px_70px_-15px_rgba(15,23,42,0.45)] ring-1 ring-slate-200/80"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <header className="flex items-center justify-between gap-3 bg-gradient-to-r from-[#1e1638] via-[#2b1f54] to-[#422e7a] px-5 py-4 text-white">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/25 backdrop-blur-sm">
              <svg className="h-5 w-5 text-purple-100" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="11" cy="8" r="4" />
                <path strokeLinecap="round" d="M4 20c0-3.3 3.1-6 7-6 1.1 0 2.1.2 3 .6" />
                <circle cx="17.5" cy="17.5" r="3" />
                <path strokeLinecap="round" d="M20 20l1.5 1.5" />
              </svg>
            </div>
            <div className="min-w-0">
              <h2 id="patient-select-title" className="text-base sm:text-lg font-bold tracking-tight text-white">
                Select Patient
              </h2>
              <p className="truncate text-[11px] sm:text-xs text-purple-100/80">
                Search by name, UHID, Aadhaar, or partner across your clinic.
              </p>
            </div>
          </div>

          <button
            type="button"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-purple-100 transition hover:bg-white/20 hover:text-white"
            onClick={onClose}
            aria-label="Close"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
              <path strokeLinecap="round" d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </header>

        {/* Search & Clinic Bar */}
        <div className="border-b border-slate-200/80 bg-slate-50/90 px-4 py-3.5 sm:px-5 space-y-2.5">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            {/* Search Input */}
            <div className="relative flex-1">
              <svg
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <circle cx="11" cy="11" r="7" />
                <path strokeLinecap="round" d="M20 20l-3.5-3.5" />
              </svg>
              <input
                ref={searchInputRef}
                id="patient-search"
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, UHID, partner, Aadhaar…"
                autoComplete="off"
                className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-16 text-xs sm:text-sm font-medium text-slate-800 placeholder:text-slate-400 shadow-sm transition focus:border-[#6345A6] focus:outline-none focus:ring-2 focus:ring-[#6345A6]/20"
              />
              {search ? (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    searchInputRef.current?.focus();
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
                  aria-label="Clear search"
                >
                  <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                    <path strokeLinecap="round" d="M6 6l12 12M18 6L6 18" />
                  </svg>
                </button>
              ) : (
                <kbd className="pointer-events-none absolute right-2.5 top-1/2 hidden -translate-y-1/2 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-semibold text-slate-400 sm:inline-block">
                  Esc
                </kbd>
              )}
            </div>

            {/* Clinic Selector */}
            <div className="relative sm:w-56 shrink-0">
              <svg
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6345A6]"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-4h6v4" />
              </svg>
              <select
                id="satellite-select"
                aria-label="Satellite Clinic"
                value={satelliteId}
                onChange={(e) => handleSatelliteChange(e.target.value)}
                className="h-10 w-full appearance-none truncate rounded-xl border border-slate-200 bg-white pl-9 pr-8 text-xs font-semibold text-slate-700 shadow-sm transition focus:border-[#6345A6] focus:outline-none focus:ring-2 focus:ring-[#6345A6]/20 cursor-pointer"
              >
                <option value="">Select clinic…</option>
                {satellites.map((sat) => (
                  <option key={sat.id} value={sat.id}>
                    {sat.name}
                  </option>
                ))}
              </select>
              <svg
                className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 9l6 6 6-6" />
              </svg>
            </div>
          </div>

          {/* Count + Quick Filters + Keyboard Hint */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-0.5 font-semibold text-slate-600 ring-1 ring-slate-200/80">
                <span className={`h-1.5 w-1.5 rounded-full ${loading ? 'bg-amber-400 animate-pulse' : 'bg-emerald-500'}`} />
                {!satelliteId
                  ? 'Select a clinic'
                  : loading
                    ? 'Loading patients…'
                    : `${filteredPatients.length} patient${filteredPatients.length === 1 ? '' : 's'}`}
              </span>

              {donorCount > 0 && (
                <div className="inline-flex rounded-full bg-slate-200/70 p-0.5">
                  <button
                    type="button"
                    onClick={() => setDonorOnly(false)}
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold transition ${
                      !donorOnly ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                    }`}
                  >
                    All
                  </button>
                  <button
                    type="button"
                    onClick={() => setDonorOnly(true)}
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold transition ${
                      donorOnly ? 'bg-amber-500 text-white shadow-sm' : 'text-slate-500 hover:text-slate-700'
                    }`}
                  >
                    Oocyte Donors ({donorCount})
                  </button>
                </div>
              )}
            </div>

            <span className="hidden sm:inline text-[10px] font-medium text-slate-400">
              ↑↓ navigate · ↵ select · double-click to open
            </span>
          </div>
        </div>

        {error && (
          <div className="mx-4 sm:mx-5 mt-3 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
            <svg className="h-4 w-4 shrink-0 text-red-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="9" />
              <path strokeLinecap="round" d="M12 8v4m0 4h.01" />
            </svg>
            <span>{error}</span>
          </div>
        )}

        {/* Patient List */}
        <div
          ref={listRef}
          className="min-h-[260px] flex-1 overflow-y-auto px-3 py-2.5 sm:px-4"
          role="listbox"
          aria-label="Patient list"
        >
          {loading ? (
            <div className="space-y-2 px-1 py-1">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="flex items-center gap-3 rounded-xl border border-slate-100 px-3 py-2.5">
                  <div className="h-9 w-9 shrink-0 animate-pulse rounded-full bg-slate-200/80" />
                  <div className="flex-1 space-y-1.5">
                    <div className="h-3.5 w-44 animate-pulse rounded bg-slate-200/80" />
                    <div className="h-2.5 w-28 animate-pulse rounded bg-slate-100" />
                  </div>
                </div>
              ))}
            </div>
          ) : !satelliteId ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/50 py-14 text-center">
              <div className="mb-2.5 flex h-11 w-11 items-center justify-center rounded-full bg-purple-100 text-[#6345A6]">
                <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3 21h18M5 21V7l7-4 7 4v14" />
                </svg>
              </div>
              <p className="text-sm font-semibold text-slate-700">Choose a clinic first</p>
              <p className="mt-0.5 text-xs text-slate-400">Select a satellite clinic above to load its patients.</p>
            </div>
          ) : !filteredPatients.length ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/50 py-14 text-center">
              <div className="mb-2.5 flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-400">
                <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="11" cy="11" r="7" />
                  <path strokeLinecap="round" d="M20 20l-3.5-3.5" />
                </svg>
              </div>
              <p className="text-sm font-semibold text-slate-700">
                {search ? 'No matching patients' : 'No patients found'}
              </p>
              <p className="mt-0.5 text-xs text-slate-400">
                {search
                  ? `Nothing matched "${search}". Try a different name, UHID, or Aadhaar.`
                  : 'This clinic does not have any patient records yet.'}
              </p>
              {search && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    searchInputRef.current?.focus();
                  }}
                  className="mt-3 rounded-lg bg-purple-50 px-3 py-1.5 text-xs font-bold text-[#6345A6] hover:bg-purple-100 transition"
                >
                  Clear search
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-1">
              {filteredPatients.map((p) => {
                const isSelected = selectedPatientId === p.id;
                const isCurrent = selectedPatient?.id === p.id;
                const ageLabel = formatAge(p.age);
                const metaParts: Array<{ label: string; value: string; mono?: boolean }> = [];
                if (p.uhid) metaParts.push({ label: 'UHID', value: p.uhid, mono: true });
                if (p.partner) metaParts.push({ label: 'Partner', value: p.partner });
                if (ageLabel) metaParts.push({ label: 'Age', value: ageLabel });
                if (p.aadhar) metaParts.push({ label: 'Aadhaar', value: p.aadhar, mono: true });
                if (!metaParts.length && p.mobile) {
                  metaParts.push({ label: 'Mobile', value: p.mobile, mono: true });
                }

                return (
                  <button
                    key={p.id}
                    data-patient-id={p.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    className={`group flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-all ${
                      isSelected
                        ? 'border-[#6345A6]/60 bg-purple-50/90 shadow-sm ring-2 ring-[#6345A6]/15'
                        : 'border-transparent hover:border-slate-200 hover:bg-slate-50/90'
                    }`}
                    onClick={() => setSelectedPatientId(p.id)}
                    onDoubleClick={() => {
                      setSelectedPatientId(p.id);
                      selectPatient(p);
                      onClose();
                    }}
                  >
                    {/* Avatar */}
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold ring-1 transition ${
                        isSelected
                          ? 'bg-[#6345A6] text-white ring-[#6345A6]'
                          : avatarStyleFor(p.id || p.name)
                      }`}
                    >
                      {patientInitials(p.name)}
                    </div>

                    {/* Details */}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`truncate text-[13px] font-bold ${
                            isSelected ? 'text-[#3b2570]' : 'text-slate-800 group-hover:text-slate-950'
                          }`}
                        >
                          {p.name}
                        </span>
                        {isCurrent && (
                          <span className="rounded-full bg-emerald-50 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-emerald-700 ring-1 ring-emerald-200/80">
                            Active
                          </span>
                        )}
                        {p.category && (
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                            {p.category}
                          </span>
                        )}
                        {p.isOocyteDonor && (
                          <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700 ring-1 ring-amber-200/70">
                            Oocyte Donor
                          </span>
                        )}
                      </div>

                      <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500">
                        {metaParts.length > 0 ? (
                          metaParts.map((m) => (
                            <span key={m.label} className="inline-flex items-center gap-1">
                              <span className="text-slate-400">{m.label}:</span>
                              <span className={m.mono ? 'font-mono font-medium text-slate-600' : 'font-medium text-slate-600'}>
                                {m.value}
                              </span>
                            </span>
                          ))
                        ) : (
                          <span className="inline-flex items-center gap-1 text-slate-400">
                            Patient ID <span className="font-mono text-slate-500">#{p.id}</span>
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Right Indicator */}
                    {isSelected ? (
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#6345A6] text-white shadow-sm">
                        <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                        </svg>
                      </span>
                    ) : (
                      <svg
                        className="h-4 w-4 shrink-0 text-slate-300 opacity-0 transition group-hover:translate-x-0.5 group-hover:opacity-100"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                      >
                        <path strokeLinecap="round" strokeLinejoin="round" d="M9 6l6 6-6 6" />
                      </svg>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <footer className="flex flex-col-reverse gap-2.5 border-t border-slate-200 bg-slate-50/90 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div className="hidden min-w-0 items-center gap-2 sm:flex">
            {highlightedPatient ? (
              <>
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#6345A6]/15 text-[10px] font-bold text-[#6345A6]">
                  {patientInitials(highlightedPatient.name)}
                </span>
                <div className="min-w-0">
                  <div className="truncate text-xs font-bold text-slate-800">
                    {highlightedPatient.name}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {highlightedPatient.uhid || `Patient #${highlightedPatient.id}`}
                  </div>
                </div>
              </>
            ) : (
              <span className="text-xs text-slate-400">No patient selected</span>
            )}
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-600 shadow-sm transition hover:bg-slate-100 hover:text-slate-800"
              onClick={onClose}
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!highlightedPatient}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#6345A6] to-[#523791] px-4 py-2 text-xs font-bold text-white shadow-sm shadow-[#6345A6]/25 transition hover:from-[#523791] hover:to-[#432b7a] disabled:cursor-not-allowed disabled:opacity-45 disabled:shadow-none"
              onClick={confirmSelection}
            >
              <span>Select Patient</span>
              <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 12h14m-5-5l5 5-5 5" />
              </svg>
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
