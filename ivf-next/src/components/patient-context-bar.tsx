'use client';

interface PatientContextBarProps {
  onSelectPatient: () => void;
  patient?: {
    name: string;
    uhid?: string;
    partner?: string;
    age?: number | null;
    gender?: string;
  } | null;
}

export function PatientContextBar({ patient, onSelectPatient }: PatientContextBarProps) {
  if (patient) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-purple-200/70 bg-gradient-to-r from-purple-50/70 via-white to-slate-50/70 px-3 py-1.5 shadow-2xs">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          <div className="flex items-center gap-2">
            <div className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#181D38] text-[11px] font-bold text-white">
              {patient.name.slice(0, 1).toUpperCase()}
              <span className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full border border-white bg-emerald-500" />
            </div>
            <span className="text-[13px] font-bold text-slate-900">{patient.name}</span>
          </div>

          <span className="rounded-md border border-purple-200 bg-purple-50 px-2 py-0.5 font-mono text-[11px] font-bold text-[#6345A6]">
            {patient.uhid || '—'}
          </span>

          <span className="hidden h-3.5 w-px bg-slate-200 sm:inline-block" />

          <span className="text-slate-500">
            Partner: <strong className="font-semibold text-slate-800">{patient.partner || '—'}</strong>
          </span>

          <span className="hidden h-3.5 w-px bg-slate-200 sm:inline-block" />

          <span className="text-slate-500">
            Age:{' '}
            <strong className="font-semibold text-slate-800">
              {patient.age ?? '—'} Y{patient.gender ? ` · ${patient.gender}` : ''}
            </strong>
          </span>
        </div>

        <button
          type="button"
          onClick={onSelectPatient}
          className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-bold text-slate-700 shadow-2xs transition hover:border-purple-300 hover:bg-purple-50 hover:text-[#6345A6]"
        >
          <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" />
          </svg>
          Change Patient
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/90 px-3 py-1.5 text-xs text-amber-950">
      <div className="flex flex-wrap items-center gap-2">
        <span className="h-2 w-2 rounded-full bg-amber-500" />
        <span className="font-bold">No patient selected</span>
        <span className="hidden text-amber-800/80 sm:inline">
          · Select a satellite clinic and patient to open clinical modules.
        </span>
      </div>
      <button
        type="button"
        onClick={onSelectPatient}
        className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-2.5 text-[11px] font-bold text-amber-900 transition hover:bg-amber-100"
      >
        Select Patient
      </button>
    </div>
  );
}
