'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { ModuleAlerts, ModuleCard, PatientRequired, usePatientIds } from '@/components/clinical/clinical-shared';
import { useAuth } from '@/contexts/auth-context';
import { ApiError } from '@/lib/api';
import {
  CycleDateOption,
  asBool,
  btApi,
  etApi,
  formatCycleDate,
  toDateInput,
} from '@/lib/services/clinical-modules';
import {
  BT_EXPANSION_OPTIONS,
  BT_ICM_OPTIONS,
  BT_TE_OPTIONS,
  ET_CELLER_OPTIONS,
  ET_GRADE_OPTIONS,
  EmbryoRow,
  MEDIA_OPTIONS,
  PROTOCOL_OPTIONS,
} from '@/lib/services/iui';
import type { LookupItem } from '@/lib/types/master';
import { CryoLocationModal } from '@/components/cryo-location-modal';

const inputCls = 'mt-0.5 h-7 w-full rounded-lg border border-slate-200 bg-slate-50/50 px-2 text-xs text-slate-900 transition focus:border-indigo-500 focus:bg-white focus:outline-none';
const labelCls = 'block text-[11px] font-semibold text-slate-600 leading-tight';
const checkCls = 'inline-flex items-center gap-1 text-[11px] font-medium text-slate-700 cursor-pointer';

const SMART_DEFAULT_OPER_TECH =
  'The patient was brought to the operating room and identified by name and bracelet by embryologist. The patient was placed in the dorsolithotomy position and the speculum inserted into the vagina. The cervix was washed with media. A trial transfer was performed with ultrasound guidance. The embryos were then placed approximately 1-5 cm. from the fundus of the uterus. The entire catheter was then removed and inspected by the embryologists to ensure that the embryos were replaced.';

const TRANSFER_ACTIONS = [
  { id: 0, name: 'Select' },
  { id: 1, name: 'Transfer' },
  { id: 2, name: 'Freeze' },
  { id: 3, name: 'Stuck' },
  { id: 4, name: 'KeepForBlast' },
  { id: 5, name: 'Discard' },
  { id: 6, name: 'Donated' },
  { id: 7, name: 'DonatedForResearch' },
];

const HOURS_12 = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'));
const MINUTES_60 = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));

type Tab = 'transfer' | 'grid' | 'summary';
type ModuleKind = 'et' | 'bt';

interface TransferEntryFormProps {
  module: ModuleKind;
}

interface TransferLookups {
  doctors: LookupItem[];
  procedures: LookupItem[];
  catheters: LookupItem[];
  patients: LookupItem[];
}

const today = () => new Date().toISOString().slice(0, 10);

function extractTimeParts(value: unknown): { hour: string; minute: string; amPm: 'AM' | 'PM' } {
  const now = new Date();
  let dt = now;
  if (value) {
    const parsed = new Date(String(value));
    if (!Number.isNaN(parsed.getTime())) dt = parsed;
  }
  const h24 = value ? dt.getUTCHours() : dt.getHours();
  const m = value ? dt.getUTCMinutes() : dt.getMinutes();
  const amPm: 'AM' | 'PM' = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return {
    hour: String(h12).padStart(2, '0'),
    minute: String(m).padStart(2, '0'),
    amPm,
  };
}

const defaultTransfer = () => {
  const t = extractTimeParts(null);
  return {
    transferDate: today(),
    transferHour: t.hour,
    transferMinute: t.minute,
    transferAmPm: t.amPm as 'AM' | 'PM',
    diagnosis: '',
    procedure: 'Fresh IVF Cycle',
    embryologist: '',
    surgeon: '' as string | number,
    progesterone: '',
    anesthesia: 0,
    anesthesiaOther: '',
    complication: 0,
    complicationNote: '',
    fbe: 0,
    fav: true,
    frv: false,
    fax: false,
    ftr: 0,
    fmtd: 0,
    fdr: 0,
    fug: 0,
    catheterId: 0,
    catheterCcd: false,
    catheterLaboTech: false,
    catheterSoftPass: false,
    catheterCook: false,
    difficultyNone: false,
    difficultySome: false,
    difficultyModerate: false,
    difficultySignificant: false,
    nextCatheter: false,
    nextWallace: true,
    nextMarrs: false,
    nextDifficult: false,
    nextDifficultyNone: true,
    nextDifficultySome: false,
    nextDifficultyModerate: false,
    nextDifficultySignificant: false,
    depthOfPlacement: 0,
    bloodOnCatheter: 0,
    embryoRemaining: 0,
    operTech: SMART_DEFAULT_OPER_TECH,
    comments: '',
    protocolUsed: 3,
    mediaUsed: 1,
    procedureDoneBy: '',
  };
};

const defaultSummary = () => ({
  etDate: today(),
  transfer: 0,
  freeze: 0,
  blastocyst: 0,
  stuck: 0,
  discard: 0,
  donate: 0,
  donateResearch: 0,
  remark: '',
});

function recomputeSummaryFromRows(
  rows: EmbryoRow[],
  prev: ReturnType<typeof defaultSummary>
): ReturnType<typeof defaultSummary> {
  return {
    ...prev,
    transfer: rows.filter((r) => Number(r.action) === 1).length,
    freeze: rows.filter((r) => Number(r.action) === 2).length,
    stuck: rows.filter((r) => Number(r.action) === 3).length,
    blastocyst: rows.filter((r) => Number(r.action) === 4).length,
    discard: rows.filter((r) => Number(r.action) === 5).length,
    donate: rows.filter((r) => Number(r.action) === 6).length,
    donateResearch: rows.filter((r) => Number(r.action) === 7).length,
  };
}

function applyTransferRecord(
  module: ModuleKind,
  transfer: ReturnType<typeof defaultTransfer>,
  summary: ReturnType<typeof defaultSummary>,
  data: Record<string, unknown>
) {
  const tn = (data.transferNote as Record<string, unknown>) || data;
  const p = module === 'et' ? 'ETTN' : 'BTTN';
  const gridP = module === 'et' ? 'ETED' : 'BTBD';
  const idKey = module === 'et' ? 'ETID' : 'BTID';
  const summaryData = (data.summary as Record<string, unknown>) || {};
  const gridKey = module === 'et' ? 'embryoRows' : 'blastocystRows';
  const rawRows = (data[gridKey] as Record<string, unknown>[]) || [];
  const firstGrid = rawRows[0] || {};

  const rawDate = tn[`${p}Date`] ?? tn['ETTNDate'];
  const timeParts = extractTimeParts(rawDate);
  const rawProg = tn[`${p}Prog`];
  const progNum = Number(rawProg || 0);

  const nextTransfer = {
    ...transfer,
    transferDate: toDateInput(rawDate),
    transferHour: timeParts.hour,
    transferMinute: timeParts.minute,
    transferAmPm: timeParts.amPm,
    diagnosis: String(tn[`${p}Diagnosis`] ?? ''),
    procedure: String(tn[`${p}Proc`] ?? ''),
    embryologist: String(tn[`${p}Embryologist`] ?? ''),
    surgeon: Number(tn[`${p}Surgeon`] ?? 0) || '',
    progesterone: progNum > 0 ? progNum.toFixed(2) : '',
    anesthesia: asBool(tn[`${p}Anesthesia`]) ? 1 : Number(tn[`${p}Anesthesia`] ?? 0),
    anesthesiaOther: String(tn[`${p}AnesOther`] ?? ''),
    complication: asBool(tn[`${p}Complication`]) ? 1 : Number(tn[`${p}Complication`] ?? 0),
    complicationNote: String(tn[`${p}CompNote`] ?? ''),
    fbe: Number(tn[`${p}FBE`] ?? 0),
    fav: asBool(tn[`${p}FAV`]),
    frv: asBool(tn[`${p}FRV`]),
    fax: asBool(tn[`${p}FAx`]),
    ftr: Number(tn[`${p}FTR`] ?? 0),
    fmtd: Number(tn[`${p}FMTD`] ?? 0),
    fdr: Number(tn[`${p}FDR`] ?? 0),
    fug: Number(tn[`${p}FUG`] ?? 0),
    catheterId: Number(tn[`${p}CatheterId`] ?? 0),
    catheterCcd: asBool(tn[`${p}CCCD`]),
    catheterLaboTech: asBool(tn[`${p}CLaboTech`]),
    catheterSoftPass: asBool(tn[`${p}CSoftPass`]),
    catheterCook: asBool(tn[`${p}CCook`]),
    difficultyNone: asBool(tn[`${p}CDNone`]),
    difficultySome: asBool(tn[`${p}CDSome`]),
    difficultyModerate: asBool(tn[`${p}CDModerate`]),
    difficultySignificant: asBool(tn[`${p}CDSignificant`]),
    nextCatheter: asBool(tn[`${p}NCatheter`]),
    nextWallace: asBool(tn[`${p}NWallace`]),
    nextMarrs: asBool(tn[`${p}NMarrs`]),
    nextDifficult: asBool(tn[`${p}NDifficult`]),
    nextDifficultyNone: asBool(tn[`${p}NDNone`]),
    nextDifficultySome: asBool(tn[`${p}NDSome`]),
    nextDifficultyModerate: asBool(tn[`${p}NDModerate`]),
    nextDifficultySignificant: asBool(tn[`${p}NDSignificant`]),
    depthOfPlacement: Number(tn[`${p}DepthOfPlacement`] ?? 0),
    bloodOnCatheter: Number(tn[`${p}BloodOnCatheter`] ?? 0),
    embryoRemaining: Number(tn[`${p}EmbryoRemaining`] ?? 0),
    operTech: String(tn[`${p}OperTech`] || SMART_DEFAULT_OPER_TECH),
    comments: String(tn[`${p}Comments`] ?? ''),
    protocolUsed: Number(firstGrid[`${gridP}ProtocolUsed`] ?? 3) || 3,
    mediaUsed: Number(firstGrid[`${gridP}MediaUsed`] ?? 1) || 1,
    procedureDoneBy: String(firstGrid[`${gridP}ProcedureDoneBy`] ?? ''),
  };

  const nextRows: EmbryoRow[] = rawRows.map((row) => ({
    etEdId: Number(row[`${gridP}ID`] || row.etEdId || 0),
    btBdId: Number(row[`${gridP}ID`] || row.btBdId || 0),
    donPatId: Number(row[`${gridP}DonPatID`] || 0) || undefined,
    source: String(row[`${gridP}Source`] || row.source || 'IVF').trim().toUpperCase(),
    celler: Number(row[`${gridP}Celler`] || row.celler || 0),
    grade: Number(row[`${gridP}Grade`] || row.grade || 0),
    teGrade: Number(row['BTTEGrade'] || row.teGrade || 0),
    action: Number(row[`${gridP}Action`] || row.action || 0),
    recipient: String(row[`${gridP}Recipient${module === 'et' ? 'ET' : 'BT'}`] || row.recipient || ''),
    recipientCycle: String(row[`${gridP}RecipientCycle${module === 'et' ? 'ET' : 'BT'}`] || row.recipientCycle || ''),
    remark: String(row[`${gridP}Remark`] || row.remark || ''),
    location: String(row[`${gridP}Location`] || row.location || ''),
    isNew: false,
  }));

  const sumPrefix = module === 'et' ? 'ETEDS' : 'BTBDS';
  const nextSummary = {
    ...summary,
    etDate: toDateInput(summaryData['ETDate'] ?? rawDate),
    transfer: Number(summaryData[`${sumPrefix}Transfer`] ?? 0),
    freeze: Number(summaryData[`${sumPrefix}Freeze`] ?? 0),
    blastocyst: Number(summaryData[`${sumPrefix}Blastocyst`] ?? 0),
    stuck: Number(summaryData[`${sumPrefix}Stuck`] ?? 0),
    discard: Number(summaryData[`${sumPrefix}Discard`] ?? 0),
    donate: Number(summaryData[`${sumPrefix}Donate`] ?? 0),
    donateResearch: Number(summaryData[`ETEDSDonateResearch`] ?? 0),
    remark: String(summaryData[`${sumPrefix}Remark`] ?? ''),
  };

  const donorId = Number(firstGrid[`${gridP}DonPatID`] || 0);

  return {
    recordId: String(tn[idKey] || data[idKey] || ''),
    donorPatId: donorId,
    transfer: nextTransfer,
    summary: nextSummary,
    rows: nextRows,
  };
}

export function TransferEntryForm({ module }: TransferEntryFormProps) {
  const router = useRouter();
  const api = module === 'et' ? etApi : btApi;
  const title = module === 'et' ? 'Embryo Transfer (ET)' : 'Blastocyst Transfer (BT)';
  const idLabel = module === 'et' ? 'ET Id' : 'BT Id';
  const idField = module === 'et' ? 'etId' : 'btId';
  const gridTabLabel = module === 'et' ? 'Embryo Details' : 'Blastocyst Details';
  const dateField = module === 'et' ? 'etDate' : 'btDate';

  const { token } = useAuth();
  const { patId, satId, ready } = usePatientIds();

  const [cycId, setCycId] = useState('');
  const [cycleDate, setCycleDate] = useState('');
  const [recordId, setRecordId] = useState('');
  const [cycleDates, setCycleDates] = useState<CycleDateOption[]>([]);
  const cycleDatesRef = useRef<CycleDateOption[]>([]);
  cycleDatesRef.current = cycleDates;
  const [lookups, setLookups] = useState<TransferLookups>({
    doctors: [],
    procedures: [],
    catheters: [],
    patients: [],
  });
  const [transfer, setTransfer] = useState(defaultTransfer);
  const [summary, setSummary] = useState(defaultSummary);
  const [gridRows, setGridRows] = useState<EmbryoRow[]>([]);
  const [activeTab, setActiveTab] = useState<Tab>('transfer');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [isUpdate, setIsUpdate] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // SMART Donor / Allotted Cleaved or KeepForBlast state
  const [donorPatId, setDonorPatId] = useState<number>(0);
  const [donorCycleDates, setDonorCycleDates] = useState<CycleDateOption[]>([]);
  const [donorCycId, setDonorCycId] = useState('');
  const [allottedIvf, setAllottedIvf] = useState(0);
  const [allottedIcsi, setAllottedIcsi] = useState(0);
  const [allottedSourceLabel, setAllottedSourceLabel] = useState('');
  const [genIvfCount, setGenIvfCount] = useState(0);
  const [genIcsiCount, setGenIcsiCount] = useState(0);

  // Recipient Cycles map keyed by recipient patId
  const [recipientCyclesMap, setRecipientCyclesMap] = useState<Record<number, string[]>>({});

  // Location Modal State
  const [showLocModal, setShowLocModal] = useState(false);
  const [locRowIndex, setLocRowIndex] = useState<number | null>(null);

  function addRow(source: 'IVF' | 'ICSI' = 'IVF') {
    setGridRows((rows) => {
      const next = [
        ...rows,
        {
          source,
          donPatId: donorPatId || patId,
          celler: 0,
          grade: 0,
          teGrade: 0,
          action: 0,
          recipient: '',
          recipientCycle: '',
          remark: '',
          location: '',
          isNew: true,
        },
      ];
      setSummary((s) => recomputeSummaryFromRows(next, s));
      return next;
    });
  }

  function handleGenerateRows(ivfCnt = genIvfCount, icsiCnt = genIcsiCount) {
    const newRows: EmbryoRow[] = [];
    for (let i = 0; i < ivfCnt; i++) {
      newRows.push({
        source: 'IVF',
        donPatId: donorPatId || patId,
        celler: 0,
        grade: 0,
        teGrade: 0,
        action: 0,
        recipient: '',
        recipientCycle: '',
        remark: '',
        location: '',
        isNew: true,
      });
    }
    for (let i = 0; i < icsiCnt; i++) {
      newRows.push({
        source: 'ICSI',
        donPatId: donorPatId || patId,
        celler: 0,
        grade: 0,
        teGrade: 0,
        action: 0,
        recipient: '',
        recipientCycle: '',
        remark: '',
        location: '',
        isNew: true,
      });
    }
    if (newRows.length > 0) {
      setGridRows((prev) => {
        const next = [...prev, ...newRows];
        setSummary((s) => recomputeSummaryFromRows(next, s));
        return next;
      });
    }
  }

  function openLocationModal(index: number) {
    setLocRowIndex(index);
    setShowLocModal(true);
  }

  function handleApplyLocation(finalLoc: string) {
    if (locRowIndex !== null) {
      setGridRows((rows) => {
        const next = rows.map((r, i) =>
          i === locRowIndex
            ? {
                ...r,
                location: finalLoc,
                action: r.action === 0 && finalLoc ? 2 : r.action,
              }
            : r
        );
        setSummary((s) => recomputeSummaryFromRows(next, s));
        return next;
      });
    }
    setShowLocModal(false);
  }

  async function handleActionChange(rowIndex: number, nextAction: number) {
    setGridRows((rows) => {
      const next = rows.map((r, i) => {
        if (i !== rowIndex) return r;
        return {
          ...r,
          action: nextAction,
          location: nextAction === 2 ? r.location : nextAction === 6 ? r.location : '',
          recipient: nextAction === 6 ? r.recipient : '',
          recipientCycle: nextAction === 6 ? r.recipientCycle : '',
        };
      });
      setSummary((s) => recomputeSummaryFromRows(next, s));
      return next;
    });

    // SMART: Selecting Freeze opens Cryo Location modal automatically
    if (nextAction === 2) {
      openLocationModal(rowIndex);
    }
  }

  async function handleRecipientChange(rowIndex: number, nextRecipientId: string) {
    const recNum = Number(nextRecipientId || 0);
    setGridRows((rows) =>
      rows.map((r, i) => (i === rowIndex ? { ...r, recipient: nextRecipientId, recipientCycle: '' } : r))
    );
    if (token && recNum > 0 && !recipientCyclesMap[recNum]) {
      try {
        const cycles = await api.getRecipientCycles(token, recNum);
        setRecipientCyclesMap((prev) => ({ ...prev, [recNum]: cycles }));
      } catch {
        // ignore
      }
    }
  }

  const handleDonorPatientChange = useCallback(
    async (nextDonorId: number, autoSelectCycId = '') => {
      setDonorPatId(nextDonorId);
      if (!token || !nextDonorId) {
        setDonorCycleDates([]);
        setDonorCycId('');
        return;
      }
      try {
        const dates = await api.getDonorCycles(token, nextDonorId, satId);
        setDonorCycleDates(dates);
        if (autoSelectCycId && dates.some((d) => String(d.cycId) === autoSelectCycId)) {
          setDonorCycId(autoSelectCycId);
        } else if (dates.length > 0) {
          setDonorCycId(String(dates[0].cycId));
          const counts = await api.getAllotted(
            token,
            nextDonorId,
            satId,
            String(dates[0].cycId),
            formatCycleDate(dates[0].cycleDate)
          );
          setAllottedIvf(counts.ivf);
          setAllottedIcsi(counts.icsi);
          setGenIvfCount(counts.ivf);
          setGenIcsiCount(counts.icsi);
        } else {
          setDonorCycId('');
        }
      } catch {
        setDonorCycleDates([]);
      }
    },
    [token, satId, api]
  );

  const onDonorCycleChange = async (nextDonorCycId: string) => {
    setDonorCycId(nextDonorCycId);
    if (!token || !donorPatId || !nextDonorCycId) return;
    const found = donorCycleDates.find((d) => String(d.cycId) === nextDonorCycId);
    try {
      const counts = await api.getAllotted(
        token,
        donorPatId,
        satId,
        nextDonorCycId,
        found ? formatCycleDate(found.cycleDate) : ''
      );
      setAllottedIvf(counts.ivf);
      setAllottedIcsi(counts.icsi);
      setGenIvfCount(counts.ivf);
      setGenIcsiCount(counts.icsi);
    } catch {
      // ignore
    }
  };

  const onCycleChange = useCallback(
    async (nextCycId: string, availableDates?: CycleDateOption[]) => {
      if (!token || !nextCycId) {
        setShowForm(false);
        setCycId('');
        return;
      }
      const datesList = availableDates || cycleDatesRef.current;
      const selected = datesList.find((c) => String(c.cycId) === nextCycId);
      if (!selected) return;

      setLoading(true);
      setError('');
      setSuccess('');
      setCycId(nextCycId);
      setCycleDate(selected.cycleDate);
      const formatted = formatCycleDate(selected.cycleDate);

      // Default donor dropdown to current patient & current cycle (SMART EnsureEtDonorMatchesPatientAndCycle)
      setDonorPatId(patId);
      setDonorCycleDates(datesList);
      setDonorCycId(nextCycId);

      try {
        const res = await api.loadRecord(token, patId, satId, nextCycId, formatted);
        const ivfAllot = res.allotted?.ivf ?? 0;
        const icsiAllot = res.allotted?.icsi ?? 0;
        setAllottedIvf(ivfAllot);
        setAllottedIcsi(icsiAllot);
        setAllottedSourceLabel(res.allotted?.sourceLabel || '');

        if (res.exists && res.data) {
          const applied = applyTransferRecord(module, defaultTransfer(), defaultSummary(), res.data);
          setRecordId(applied.recordId);
          setTransfer(applied.transfer);
          setSummary(applied.summary);
          setGridRows(applied.rows);
          setGenIvfCount(applied.rows.filter((r) => r.source === 'IVF').length || ivfAllot);
          setGenIcsiCount(applied.rows.filter((r) => r.source === 'ICSI').length || icsiAllot);
          if (applied.donorPatId && applied.donorPatId !== patId) {
            void handleDonorPatientChange(applied.donorPatId, nextCycId);
          }
          // Preload recipient cycles for any saved Donated rows
          const recIds = Array.from(
            new Set(applied.rows.filter((r) => Number(r.action) === 6 && Number(r.recipient) > 0).map((r) => Number(r.recipient)))
          );
          for (const rid of recIds) {
            api.getRecipientCycles(token, rid).then((cycles) => {
              setRecipientCyclesMap((prev) => ({ ...prev, [rid]: cycles }));
            }).catch(() => {});
          }
          setIsUpdate(true);
        } else {
          setRecordId('');
          setTransfer(defaultTransfer());
          setGenIvfCount(ivfAllot);
          setGenIcsiCount(icsiAllot);

          // SMART auto-row generation on first load from IVF/ICSI cleaved (ET) or KeepForBlast (BT)
          const initialRows: EmbryoRow[] = [];
          for (let i = 0; i < ivfAllot; i++) {
            initialRows.push({
              source: 'IVF',
              donPatId: patId,
              celler: 0,
              grade: 0,
              teGrade: 0,
              action: 0,
              recipient: '',
              recipientCycle: '',
              remark: '',
              location: '',
              isNew: true,
            });
          }
          for (let i = 0; i < icsiAllot; i++) {
            initialRows.push({
              source: 'ICSI',
              donPatId: patId,
              celler: 0,
              grade: 0,
              teGrade: 0,
              action: 0,
              recipient: '',
              recipientCycle: '',
              remark: '',
              location: '',
              isNew: true,
            });
          }
          setGridRows(initialRows);
          setSummary(defaultSummary());
          setIsUpdate(false);
        }
        setShowForm(true);
        setActiveTab('transfer');
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Failed to load record.');
      } finally {
        setLoading(false);
      }
    },
    [token, patId, satId, api, module, handleDonorPatientChange]
  );

  const onCycleChangeRef = useRef(onCycleChange);
  onCycleChangeRef.current = onCycleChange;

  const init = useCallback(async () => {
    if (!token || !ready) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    setShowForm(false);
    setCycId('');
    setRecordId('');
    try {
      const [dates, lk] = await Promise.all([
        api.getCycleDates(token, patId, satId),
        api.getLookups<TransferLookups>(token, satId).catch(() => ({
          doctors: [],
          procedures: [],
          catheters: [],
          patients: [],
        })),
      ]);
      cycleDatesRef.current = dates;
      setCycleDates(dates);
      setLookups({
        doctors: lk.doctors || [],
        procedures: lk.procedures || [],
        catheters: lk.catheters || [],
        patients: lk.patients || [],
      });

      if (typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search);
        const urlCycId = params.get('cycId');
        if (urlCycId && dates.some((d) => String(d.cycId) === urlCycId)) {
          await onCycleChangeRef.current(urlCycId, dates);
        } else if (dates.length === 1) {
          await onCycleChangeRef.current(String(dates[0].cycId), dates);
        }
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : `Failed to load ${module.toUpperCase()} module.`);
    } finally {
      setLoading(false);
    }
  }, [token, ready, patId, satId, api, module]);

  useEffect(() => {
    void init();
  }, [init]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!token || !cycId) return;
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const payload: Record<string, unknown> = {
        mode: isUpdate ? 'update' : 'insert',
        patId,
        satId,
        donPatId: donorPatId || patId,
        cycId,
        cycleDate,
        [idField]: recordId,
        [dateField]: summary.etDate,
        transferNote: transfer,
        protocolUsed: transfer.protocolUsed,
        mediaUsed: transfer.mediaUsed,
        procedureDoneBy: transfer.procedureDoneBy,
        summary,
      };
      payload[module === 'et' ? 'embryoRows' : 'blastocystRows'] = gridRows;

      const res = await api.save(token, payload);
      setSuccess(res.message);
      setIsUpdate(true);
      const savedId = (res.data as Record<string, string>)[idField];
      if (savedId) setRecordId(savedId);

      // Reload from DB to sync IDs (ETEDID/BTBDID)
      const reloaded = await api.loadRecord(token, patId, satId, cycId, formatCycleDate(cycleDate));
      if (reloaded.exists && reloaded.data) {
        const applied = applyTransferRecord(module, defaultTransfer(), defaultSummary(), reloaded.data);
        setGridRows(applied.rows);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save record.');
    } finally {
      setSaving(false);
    }
  }

  function cancel() {
    setShowForm(false);
    setCycId('');
    setCycleDate('');
    setRecordId('');
    setIsUpdate(false);
    setSuccess('');
    setError('');
  }

  const headerRight = (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={() => router.back()}
        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-bold text-slate-700 hover:bg-slate-50"
      >
        ← Previous
      </button>
      <Link
        href="/oocyte-embryo"
        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
      >
        Oocyte &amp; Embryo
      </Link>
      {module === 'et' ? (
        <Link
          href={cycId ? `/bt?cycId=${encodeURIComponent(cycId)}` : '/bt'}
          className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-bold text-indigo-700 hover:bg-indigo-100"
        >
          Go to BT Module →
        </Link>
      ) : (
        <Link
          href={cycId ? `/et?cycId=${encodeURIComponent(cycId)}` : '/et'}
          className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-bold text-indigo-700 hover:bg-indigo-100"
        >
          ← Back to ET Module
        </Link>
      )}
    </div>
  );

  // Include saved procedure option if not present in master list
  const procedureOptions = [...lookups.procedures];
  if (transfer.procedure && !procedureOptions.some((p) => p.name === transfer.procedure)) {
    procedureOptions.unshift({ id: 0, name: transfer.procedure });
  }

  return (
    <PatientRequired>
      <ModuleCard title={title}>
        <ModuleAlerts error={error} success={success} />
        {loading && !showForm && <p className="text-xs text-slate-500">Loading cycles…</p>}

        {/* Cycle Selection Header + Quick Actions on one compact bar */}
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-2.5 py-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700">
              <span>Cycle:</span>
              <select
                value={cycId}
                onChange={(e) => void onCycleChange(e.target.value)}
                className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-900 min-w-[260px] sm:min-w-[420px] max-w-full"
              >
                <option value="">-- Select Cycle Date --</option>
                {cycleDates.map((item) => (
                  <option key={item.cycId} value={item.cycId}>
                    {item.label ||
                      `${item.cycId} (${new Date(item.cycleDate).toLocaleDateString('en-GB', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      })})`}
                  </option>
                ))}
              </select>
            </label>

            {recordId && (
              <div className="flex items-center gap-1.5">
                <span className="rounded-md bg-indigo-100 px-2 py-0.5 font-mono text-[11px] font-bold text-indigo-800">
                  {idLabel}: {recordId}
                </span>
                <span className="rounded-md bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                  Saved
                </span>
              </div>
            )}

            {showForm && !recordId && (
              <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                New {module.toUpperCase()}
              </span>
            )}

            {showForm && (
              <span className="text-[11px] text-slate-500">
                {allottedSourceLabel}:{' '}
                <strong className="text-slate-800">
                  IVF {allottedIvf} · ICSI {allottedIcsi}
                </strong>
              </span>
            )}
          </div>

          {headerRight}
        </div>

        {showForm && (
          <>
            <nav className="mb-2 flex flex-wrap gap-1 border-b border-slate-200">
              {(
                [
                  ['transfer', '1. Transfer Note'],
                  ['grid', `2. ${gridTabLabel} (${gridRows.length})`],
                  ['summary', '3. Summary'],
                ] as const
              ).map(([tab, label]) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setActiveTab(tab)}
                  className={`border-b-2 px-2.5 py-1 text-xs font-bold transition ${
                    activeTab === tab
                      ? 'border-indigo-600 text-indigo-700'
                      : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {label}
                </button>
              ))}
            </nav>

            <form onSubmit={handleSubmit} className="space-y-2">
              {/* TAB 1: TRANSFER NOTE (Compact Single Screen) */}
              {activeTab === 'transfer' && (
                <div className="space-y-2">
                  {/* Top clinical metadata strip */}
                  <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-200 bg-white p-2 md:grid-cols-4 xl:grid-cols-6">
                    <label className={labelCls}>
                      Diagnosis
                      <input
                        value={transfer.diagnosis}
                        onChange={(e) => setTransfer((t) => ({ ...t, diagnosis: e.target.value }))}
                        placeholder="Diagnosis"
                        className={inputCls}
                      />
                    </label>

                    <label className={labelCls}>
                      Procedure
                      <select
                        value={transfer.procedure}
                        onChange={(e) => setTransfer((t) => ({ ...t, procedure: e.target.value }))}
                        className={inputCls}
                      >
                        <option value="">Select Procedure</option>
                        {procedureOptions.map((pr, idx) => (
                          <option key={`${pr.id}-${idx}`} value={pr.name}>
                            {pr.name}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className={labelCls}>
                      Date of {module === 'et' ? 'E.T.' : 'B.T.'}
                      <input
                        type="date"
                        value={transfer.transferDate}
                        onChange={(e) => setTransfer((t) => ({ ...t, transferDate: e.target.value }))}
                        className={inputCls}
                      />
                    </label>

                    <div className={labelCls}>
                      Transfer Time (Hr : Min : AM/PM)
                      <div className="mt-0.5 flex items-center gap-1">
                        <select
                          value={transfer.transferHour}
                          onChange={(e) => setTransfer((t) => ({ ...t, transferHour: e.target.value }))}
                          className="h-7 flex-1 rounded-lg border border-slate-200 bg-slate-50/50 px-1 text-xs"
                        >
                          {HOURS_12.map((h) => (
                            <option key={h} value={h}>
                              {h}
                            </option>
                          ))}
                        </select>
                        <span className="font-bold">:</span>
                        <select
                          value={transfer.transferMinute}
                          onChange={(e) => setTransfer((t) => ({ ...t, transferMinute: e.target.value }))}
                          className="h-7 flex-1 rounded-lg border border-slate-200 bg-slate-50/50 px-1 text-xs"
                        >
                          {MINUTES_60.map((m) => (
                            <option key={m} value={m}>
                              {m}
                            </option>
                          ))}
                        </select>
                        <select
                          value={transfer.transferAmPm}
                          onChange={(e) =>
                            setTransfer((t) => ({ ...t, transferAmPm: e.target.value as 'AM' | 'PM' }))
                          }
                          className="h-7 w-14 rounded-lg border border-slate-200 bg-slate-50/50 px-1 text-xs font-semibold"
                        >
                          <option value="AM">AM</option>
                          <option value="PM">PM</option>
                        </select>
                      </div>
                    </div>

                    <label className={labelCls}>
                      Surgeon
                      <select
                        value={String(transfer.surgeon)}
                        onChange={(e) => setTransfer((t) => ({ ...t, surgeon: e.target.value }))}
                        className={inputCls}
                      >
                        <option value="">Select Surgeon</option>
                        {lookups.doctors.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className={labelCls}>
                      Embryologist
                      <input
                        value={transfer.embryologist}
                        onChange={(e) => setTransfer((t) => ({ ...t, embryologist: e.target.value }))}
                        placeholder="Embryologist name"
                        className={inputCls}
                      />
                    </label>

                    <label className={labelCls}>
                      Progesterone on {module === 'et' ? 'ET' : 'BT'} Day (ng/ml)
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={transfer.progesterone}
                        onChange={(e) => setTransfer((t) => ({ ...t, progesterone: e.target.value }))}
                        placeholder="0.00"
                        className={inputCls}
                      />
                    </label>

                    <div className={labelCls}>
                      Anesthesia
                      <div className="mt-2 flex items-center gap-4">
                        <label className={checkCls}>
                          <input
                            type="radio"
                            checked={transfer.anesthesia === 0}
                            onChange={() => setTransfer((t) => ({ ...t, anesthesia: 0, anesthesiaOther: '' }))}
                          />
                          None
                        </label>
                        <label className={checkCls}>
                          <input
                            type="radio"
                            checked={transfer.anesthesia !== 0}
                            onChange={() => setTransfer((t) => ({ ...t, anesthesia: 1 }))}
                          />
                          Other
                        </label>
                      </div>
                    </div>

                    {transfer.anesthesia !== 0 && (
                      <label className={labelCls}>
                        Anesthesia Details
                        <input
                          value={transfer.anesthesiaOther}
                          onChange={(e) => setTransfer((t) => ({ ...t, anesthesiaOther: e.target.value }))}
                          placeholder="Specify anesthesia"
                          className={inputCls}
                        />
                      </label>
                    )}

                    <div className={labelCls}>
                      Complications
                      <div className="mt-2 flex items-center gap-4">
                        <label className={checkCls}>
                          <input
                            type="radio"
                            checked={transfer.complication === 0}
                            onChange={() => setTransfer((t) => ({ ...t, complication: 0, complicationNote: '' }))}
                          />
                          None
                        </label>
                        <label className={checkCls}>
                          <input
                            type="radio"
                            checked={transfer.complication !== 0}
                            onChange={() => setTransfer((t) => ({ ...t, complication: 1 }))}
                          />
                          Yes
                        </label>
                      </div>
                    </div>

                    {transfer.complication !== 0 && (
                      <label className={`${labelCls} md:col-span-2`}>
                        Complication Note
                        <input
                          value={transfer.complicationNote}
                          onChange={(e) => setTransfer((t) => ({ ...t, complicationNote: e.target.value }))}
                          placeholder="Describe complication"
                          className={inputCls}
                        />
                      </label>
                    )}
                  </div>

                  {/* Two-column body: Left = Findings + Catheter + Placement; Right = Operative Technique & Comments */}
                  <div className="grid grid-cols-1 gap-2 lg:grid-cols-2">
                    <div className="space-y-2">
                      {/* Findings */}
                      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                        <div className="border-b border-slate-100 bg-slate-50/90 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-700">
                          Findings
                        </div>
                        <div className="divide-y divide-slate-100 px-2.5 py-1.5 space-y-1 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-3 pt-0.5">
                            <span className="font-semibold text-slate-700">Bimanual Exam:</span>
                            <div className="flex items-center gap-3">
                              <label className={checkCls}>
                                <input type="radio" checked={transfer.fbe === 0} onChange={() => setTransfer((t) => ({ ...t, fbe: 0 }))} />
                                No
                              </label>
                              <label className={checkCls}>
                                <input type="radio" checked={transfer.fbe === 1} onChange={() => setTransfer((t) => ({ ...t, fbe: 1 }))} />
                                Yes
                              </label>
                              <span className="mx-1 text-slate-300">|</span>
                              <label className={checkCls}>
                                <input type="checkbox" checked={transfer.fav} onChange={(e) => setTransfer((t) => ({ ...t, fav: e.target.checked }))} />
                                AV
                              </label>
                              <label className={checkCls}>
                                <input type="checkbox" checked={transfer.frv} onChange={(e) => setTransfer((t) => ({ ...t, frv: e.target.checked }))} />
                                RV
                              </label>
                              <label className={checkCls}>
                                <input type="checkbox" checked={transfer.fax} onChange={(e) => setTransfer((t) => ({ ...t, fax: e.target.checked }))} />
                                Ax
                              </label>
                            </div>
                          </div>

                          {(
                            [
                              ['ftr', 'Tenaculum Required'],
                              ['fmtd', 'Mock Transfer Done'],
                              ['fdr', 'Dilator Required'],
                              ['fug', 'Ultrasound Guidance'],
                            ] as const
                          ).map(([key, label]) => (
                            <div key={key} className="flex items-center justify-between pt-1">
                              <span className="font-semibold text-slate-700">{label}:</span>
                              <div className="flex items-center gap-4">
                                <label className={checkCls}>
                                  <input
                                    type="radio"
                                    checked={transfer[key] === 0}
                                    onChange={() => setTransfer((t) => ({ ...t, [key]: 0 }))}
                                  />
                                  No
                                </label>
                                <label className={checkCls}>
                                  <input
                                    type="radio"
                                    checked={transfer[key] === 1}
                                    onChange={() => setTransfer((t) => ({ ...t, [key]: 1 }))}
                                  />
                                  Yes
                                </label>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Catheter */}
                      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                        <div className="border-b border-slate-100 bg-slate-50/90 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-700">
                          Catheter
                        </div>
                        <div className="p-2 space-y-1.5 text-xs">
                          <label className={labelCls}>
                            Catheter Used (Master)
                            <select
                              value={transfer.catheterId}
                              onChange={(e) =>
                                setTransfer((t) => ({ ...t, catheterId: Number(e.target.value) }))
                              }
                              className={inputCls}
                            >
                              <option value={0}>Select Catheter</option>
                              {lookups.catheters.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.name}
                                </option>
                              ))}
                            </select>
                          </label>

                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-slate-700">Difficulty:</span>
                            <div className="flex flex-wrap items-center gap-3">
                              {(
                                [
                                  ['difficultyNone', 'NONE'],
                                  ['difficultySome', 'SOME'],
                                  ['difficultyModerate', 'MODERATE'],
                                  ['difficultySignificant', 'SIGNIFICANT'],
                                ] as const
                              ).map(([k, lbl]) => (
                                <label key={k} className={checkCls}>
                                  <input
                                    type="checkbox"
                                    checked={transfer[k]}
                                    onChange={(e) => setTransfer((t) => ({ ...t, [k]: e.target.checked }))}
                                  />
                                  {lbl}
                                </label>
                              ))}
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Next Catheter (Conditional) */}
                      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                        <div className="border-b border-slate-100 bg-slate-50/90 px-2.5 py-1 text-[11px] font-bold text-slate-700 flex items-center gap-2">
                          <input
                            id="nextCatheterToggle"
                            type="checkbox"
                            checked={transfer.nextCatheter}
                            onChange={(e) => setTransfer((t) => ({ ...t, nextCatheter: e.target.checked }))}
                          />
                          <label htmlFor="nextCatheterToggle" className="cursor-pointer uppercase tracking-wider">
                            If Failed First Attempt, Next Catheter
                          </label>
                        </div>
                        {transfer.nextCatheter && (
                          <div className="p-2 space-y-1.5 text-xs">
                            <div className="flex flex-wrap items-center gap-4">
                              {(
                                [
                                  ['nextWallace', 'WALLACE'],
                                  ['nextMarrs', 'MARRS'],
                                  ['nextDifficult', 'DIFFICULT'],
                                ] as const
                              ).map(([k, lbl]) => (
                                <label key={k} className={checkCls}>
                                  <input
                                    type="checkbox"
                                    checked={transfer[k]}
                                    onChange={(e) => setTransfer((t) => ({ ...t, [k]: e.target.checked }))}
                                  />
                                  {lbl}
                                </label>
                              ))}
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2">
                              <span className="font-semibold text-slate-700">Next Difficulty:</span>
                              <div className="flex flex-wrap items-center gap-3">
                                {(
                                  [
                                    ['nextDifficultyNone', 'NONE'],
                                    ['nextDifficultySome', 'SOME'],
                                    ['nextDifficultyModerate', 'MODERATE'],
                                    ['nextDifficultySignificant', 'SIGNIFICANT'],
                                  ] as const
                                ).map(([k, lbl]) => (
                                  <label key={k} className={checkCls}>
                                    <input
                                      type="checkbox"
                                      checked={transfer[k]}
                                      onChange={(e) => setTransfer((t) => ({ ...t, [k]: e.target.checked }))}
                                    />
                                    {lbl}
                                  </label>
                                ))}
                              </div>
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Depth of placement & Post-transfer catheter checks */}
                      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                        <div className="border-b border-slate-100 bg-slate-50/90 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-700">
                          Placement &amp; Catheter Check
                        </div>
                        <div className="p-2 space-y-1.5 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-slate-700">Depth Of Placement (cms):</span>
                            <input
                              type="number"
                              step="0.1"
                              min="0"
                              value={transfer.depthOfPlacement}
                              onChange={(e) =>
                                setTransfer((t) => ({ ...t, depthOfPlacement: Number(e.target.value) || 0 }))
                              }
                              className="h-7 w-20 rounded-lg border border-slate-200 px-2 text-xs font-bold text-center"
                            />
                          </div>
                          <div className="flex items-center justify-between gap-3">
                            <span className="font-semibold text-slate-700">Blood on Catheter:</span>
                            <div className="flex items-center gap-3">
                              {[
                                [0, 'NONE'],
                                [1, 'SOME'],
                                [2, 'A LOT'],
                              ].map(([v, lbl]) => (
                                <label key={v} className={checkCls}>
                                  <input
                                    type="radio"
                                    checked={transfer.bloodOnCatheter === v}
                                    onChange={() => setTransfer((t) => ({ ...t, bloodOnCatheter: Number(v) }))}
                                  />
                                  {lbl}
                                </label>
                              ))}
                            </div>
                          </div>
                          <div className="flex items-center justify-between gap-3">
                            <span className="font-semibold text-slate-700">
                              Embryos Remaining in Catheter after Transfer:
                            </span>
                            <div className="flex items-center gap-4">
                              <label className={checkCls}>
                                <input
                                  type="radio"
                                  checked={transfer.embryoRemaining === 0}
                                  onChange={() => setTransfer((t) => ({ ...t, embryoRemaining: 0 }))}
                                />
                                No
                              </label>
                              <label className={checkCls}>
                                <input
                                  type="radio"
                                  checked={transfer.embryoRemaining === 1}
                                  onChange={() => setTransfer((t) => ({ ...t, embryoRemaining: 1 }))}
                                />
                                Yes
                              </label>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Operative Technique & Comments */}
                    <div className="rounded-xl border border-slate-200 bg-white overflow-hidden flex flex-col">
                      <div className="border-b border-slate-100 bg-slate-50/90 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-700">
                        Operative Techniques
                      </div>
                      <div className="p-2 space-y-2 flex-1 flex flex-col">
                        <label className={`${labelCls} flex-1 flex flex-col`}>
                          Operative Technique
                          <textarea
                            value={transfer.operTech}
                            onChange={(e) => setTransfer((t) => ({ ...t, operTech: e.target.value }))}
                            rows={4}
                            maxLength={500}
                            className="mt-0.5 w-full flex-1 rounded-lg border border-slate-200 bg-slate-50/50 px-2 py-1 text-xs leading-snug focus:border-indigo-500 focus:bg-white focus:outline-none"
                          />
                        </label>
                        <label className={labelCls}>
                          Comments
                          <textarea
                            value={transfer.comments}
                            onChange={(e) => setTransfer((t) => ({ ...t, comments: e.target.value }))}
                            rows={2}
                            maxLength={500}
                            placeholder="Additional clinical comments..."
                            className="mt-0.5 w-full rounded-lg border border-slate-200 bg-slate-50/50 px-2 py-1 text-xs focus:border-indigo-500 focus:bg-white focus:outline-none"
                          />
                        </label>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: EMBRYO / BLASTOCYST DETAILS + LIVE SUMMARY (SMART dv2ET / dv2BT parity) */}
              {activeTab === 'grid' && (
                <div className="space-y-2">
                  {/* Donor / Source Cycle & Allotted Counts */}
                  <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-2 space-y-1.5">
                    <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
                      <label className={labelCls}>
                        Source Patient / Donor Name
                        <select
                          value={donorPatId}
                          onChange={(e) => void handleDonorPatientChange(Number(e.target.value))}
                          className={inputCls}
                        >
                          <option value={patId}>Current Patient (Self)</option>
                          {lookups.patients
                            .filter((p) => p.id !== patId)
                            .map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name} (PatID: {p.id})
                              </option>
                            ))}
                        </select>
                      </label>

                      <label className={labelCls}>
                        Source Cycle Date
                        <select
                          value={donorCycId}
                          onChange={(e) => void onDonorCycleChange(e.target.value)}
                          className={inputCls}
                        >
                          <option value="">Select Cycle</option>
                          {donorCycleDates.map((d) => (
                            <option key={d.cycId} value={d.cycId}>
                              {d.label || d.cycId}
                            </option>
                          ))}
                        </select>
                      </label>

                      <div className={labelCls}>
                        {module === 'et' ? 'Cleaved Allotted (IVF / ICSI)' : 'KeepForBlast from ET (IVF / ICSI)'}
                        <div className="mt-0.5 flex h-7 items-center gap-2 rounded-lg border border-slate-200 bg-slate-100 px-2.5 text-xs font-bold text-slate-800">
                          <span>IVF: {allottedIvf}</span>
                          <span className="text-slate-400">|</span>
                          <span>ICSI: {allottedIcsi}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-1.5">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="font-semibold text-slate-600">IVF:</span>
                        <input
                          type="number"
                          min="0"
                          value={genIvfCount}
                          onChange={(e) => setGenIvfCount(Math.max(0, parseInt(e.target.value) || 0))}
                          className="h-7 w-12 rounded-lg border border-slate-300 bg-white px-1.5 text-center font-bold"
                        />
                        <span className="font-semibold text-slate-600">ICSI:</span>
                        <input
                          type="number"
                          min="0"
                          value={genIcsiCount}
                          onChange={(e) => setGenIcsiCount(Math.max(0, parseInt(e.target.value) || 0))}
                          className="h-7 w-12 rounded-lg border border-slate-300 bg-white px-1.5 text-center font-bold"
                        />
                        <button
                          type="button"
                          onClick={() => handleGenerateRows(genIvfCount, genIcsiCount)}
                          className="h-7 rounded-lg bg-purple-700 px-2.5 text-[11px] font-bold text-white shadow-xs hover:bg-purple-800"
                        >
                          ADD IVF / ICSI
                        </button>
                        <button
                          type="button"
                          onClick={() => addRow('IVF')}
                          className="h-7 rounded-lg border border-purple-300 bg-white px-2 text-[11px] font-bold text-purple-700 hover:bg-purple-50"
                        >
                          + IVF Row
                        </button>
                        <button
                          type="button"
                          onClick={() => addRow('ICSI')}
                          className="h-7 rounded-lg border border-purple-300 bg-white px-2 text-[11px] font-bold text-purple-700 hover:bg-purple-50"
                        >
                          + ICSI Row
                        </button>
                      </div>

                      {module === 'et' && (
                        <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                          <span>ET Date:</span>
                          <input
                            type="date"
                            value={summary.etDate}
                            onChange={(e) => setSummary((s) => ({ ...s, etDate: e.target.value }))}
                            className="h-7 rounded-lg border border-slate-300 bg-white px-2 text-xs"
                          />
                        </label>
                      )}
                    </div>
                  </div>

                  {/* Protocol, Media & Procedure Done By Strip (matching SMART dvExtraDetails) */}
                  <div className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-white p-2 md:grid-cols-3">
                    <label className={labelCls}>
                      Procedure done by
                      <input
                        value={transfer.procedureDoneBy}
                        onChange={(e) => setTransfer((t) => ({ ...t, procedureDoneBy: e.target.value }))}
                        placeholder="Embryologist / Clinician"
                        className={inputCls}
                      />
                    </label>
                    <label className={labelCls}>
                      Media used
                      <select
                        value={transfer.mediaUsed}
                        onChange={(e) => setTransfer((t) => ({ ...t, mediaUsed: Number(e.target.value) }))}
                        className={inputCls}
                      >
                        {MEDIA_OPTIONS.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className={labelCls}>
                      Protocol used
                      <select
                        value={transfer.protocolUsed}
                        onChange={(e) => setTransfer((t) => ({ ...t, protocolUsed: Number(e.target.value) }))}
                        className={inputCls}
                      >
                        {PROTOCOL_OPTIONS.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  {/* Grid Table */}
                  {gridRows.length === 0 ? (
                    <p className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">
                      No rows yet. Use &ldquo;ADD IVF / ICSI&rdquo; or &ldquo;+ IVF Row&rdquo; above to add embryos.
                    </p>
                  ) : (
                    <div className="overflow-x-auto rounded-xl border border-slate-200">
                      <table className="min-w-full divide-y divide-slate-200 text-xs">
                        <thead className="bg-slate-800 text-left text-[11px] font-bold uppercase text-white">
                          <tr>
                            <th className="px-2 py-2">#</th>
                            <th className="px-2 py-2">Source</th>
                            <th className="px-2 py-2">{module === 'et' ? 'Celler' : 'Expansion grade'}</th>
                            <th className="px-2 py-2">{module === 'et' ? 'Grade' : 'ICM Grade'}</th>
                            {module === 'bt' ? <th className="px-2 py-2">TE Grade</th> : null}
                            <th className="px-2 py-2">Action</th>
                            <th className="px-2 py-2">Recipient</th>
                            <th className="px-2 py-2">Recipient Cycle</th>
                            <th className="px-2 py-2">Location</th>
                            <th className="px-2 py-2">Remarks</th>
                            <th className="px-2 py-2"></th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 bg-white">
                          {gridRows.map((row, index) => {
                            const isDonated = row.action === 6;
                            const recPatId = Number(row.recipient || 0);
                            const recCycles = recPatId > 0 ? recipientCyclesMap[recPatId] || [] : [];
                            return (
                              <tr key={index} className="hover:bg-slate-50/70">
                                <td className="px-2 py-1.5 font-mono font-bold text-slate-500">{index + 1}</td>
                                <td className="px-2 py-1.5">
                                  <select
                                    value={row.source || 'IVF'}
                                    onChange={(e) =>
                                      setGridRows((rows) =>
                                        rows.map((r, i) => (i === index ? { ...r, source: e.target.value } : r))
                                      )
                                    }
                                    className={`${inputCls} min-w-[74px] font-bold`}
                                  >
                                    <option value="IVF">IVF</option>
                                    <option value="ICSI">ICSI</option>
                                  </select>
                                </td>
                                <td className="px-2 py-1.5">
                                  <select
                                    value={row.celler ?? 0}
                                    onChange={(e) =>
                                      setGridRows((rows) =>
                                        rows.map((r, i) => (i === index ? { ...r, celler: Number(e.target.value) } : r))
                                      )
                                    }
                                    className={`${inputCls} min-w-[130px]`}
                                  >
                                    {(module === 'et' ? ET_CELLER_OPTIONS : BT_EXPANSION_OPTIONS).map((c) => (
                                      <option key={c.id} value={c.id}>
                                        {c.name}
                                      </option>
                                    ))}
                                  </select>
                                </td>
                                <td className="px-2 py-1.5">
                                  <select
                                    value={row.grade ?? 0}
                                    onChange={(e) =>
                                      setGridRows((rows) =>
                                        rows.map((r, i) => (i === index ? { ...r, grade: Number(e.target.value) } : r))
                                      )
                                    }
                                    className={`${inputCls} min-w-[125px]`}
                                  >
                                    {(module === 'et' ? ET_GRADE_OPTIONS : BT_ICM_OPTIONS).map((g) => (
                                      <option key={g.id} value={g.id}>
                                        {g.name}
                                      </option>
                                    ))}
                                  </select>
                                </td>
                                {module === 'bt' ? (
                                  <td className="px-2 py-1.5">
                                    <select
                                      value={row.teGrade ?? 0}
                                      onChange={(e) =>
                                        setGridRows((rows) =>
                                          rows.map((r, i) => (i === index ? { ...r, teGrade: Number(e.target.value) } : r))
                                        )
                                      }
                                      className={`${inputCls} min-w-[125px]`}
                                    >
                                      {BT_TE_OPTIONS.map((g) => (
                                        <option key={g.id} value={g.id}>
                                          {g.name}
                                        </option>
                                      ))}
                                    </select>
                                  </td>
                                ) : null}
                                <td className="px-2 py-1.5">
                                  <select
                                    value={row.action ?? 0}
                                    onChange={(e) => void handleActionChange(index, Number(e.target.value))}
                                    className={`${inputCls} min-w-[130px] font-bold text-slate-800`}
                                  >
                                    {TRANSFER_ACTIONS.map((a) => (
                                      <option key={a.id} value={a.id}>
                                        {a.name}
                                      </option>
                                    ))}
                                  </select>
                                </td>
                                <td className="px-2 py-1.5">
                                  <select
                                    value={row.recipient || ''}
                                    disabled={!isDonated}
                                    onChange={(e) => void handleRecipientChange(index, e.target.value)}
                                    className={`${inputCls} min-w-[130px] ${!isDonated ? 'bg-slate-100 text-slate-400' : ''}`}
                                  >
                                    <option value="">{isDonated ? 'Select Recipient' : '—'}</option>
                                    {lookups.patients
                                      .filter((p) => p.id !== patId)
                                      .map((p) => (
                                        <option key={p.id} value={String(p.id)}>
                                          {p.name}
                                        </option>
                                      ))}
                                  </select>
                                </td>
                                <td className="px-2 py-1.5">
                                  <select
                                    value={row.recipientCycle || ''}
                                    disabled={!isDonated || recPatId <= 0}
                                    onChange={(e) =>
                                      setGridRows((rows) =>
                                        rows.map((r, i) => (i === index ? { ...r, recipientCycle: e.target.value } : r))
                                      )
                                    }
                                    className={`${inputCls} min-w-[110px] ${!isDonated ? 'bg-slate-100 text-slate-400' : ''}`}
                                  >
                                    <option value="">{isDonated ? 'Select Cycle' : '—'}</option>
                                    {recCycles.map((cid) => (
                                      <option key={cid} value={cid}>
                                        {cid}
                                      </option>
                                    ))}
                                  </select>
                                </td>
                                <td className="px-2 py-1.5">
                                  <div className="flex items-center gap-1 min-w-[175px]">
                                    <input
                                      readOnly
                                      value={row.location || ''}
                                      placeholder="CC-.../C-..."
                                      className={`${inputCls} font-mono text-[11px] bg-slate-50`}
                                    />
                                    <button
                                      type="button"
                                      onClick={() => openLocationModal(index)}
                                      className="mt-0.5 flex h-7 items-center justify-center rounded-lg border border-purple-300 bg-purple-50 px-2 text-xs font-bold text-purple-700 hover:bg-purple-100"
                                      title="Open Cryo Location Coordinates Modal"
                                    >
                                      ...
                                    </button>
                                  </div>
                                </td>
                                <td className="px-2 py-1.5">
                                  <input
                                    value={row.remark || ''}
                                    placeholder="Remarks"
                                    onChange={(e) =>
                                      setGridRows((rows) =>
                                        rows.map((r, i) => (i === index ? { ...r, remark: e.target.value } : r))
                                      )
                                    }
                                    className={`${inputCls} min-w-[110px]`}
                                  />
                                </td>
                                <td className="px-2 py-1.5 text-center">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setGridRows((rows) => {
                                        const next = rows.filter((_, i) => i !== index);
                                        setSummary((s) => recomputeSummaryFromRows(next, s));
                                        return next;
                                      });
                                    }}
                                    className="h-8 w-8 rounded-lg text-base font-bold text-red-500 hover:bg-red-50"
                                    title="Delete row"
                                  >
                                    ×
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {/* Auto-calculated Live Summary Bar right below the grid (matching SMART ET/BT Summary) */}
                  <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                    <div className="border-b border-slate-100 bg-slate-50/90 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-700">
                      Summary (Auto-synced from Actions)
                    </div>
                    <div className="p-2 space-y-2">
                      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 xl:grid-cols-7 text-xs">
                        {(
                          [
                            ['transfer', 'Transfer'],
                            ['freeze', 'Freeze'],
                            ['stuck', 'Stuck'],
                            ['blastocyst', 'Keep For Blastocyst'],
                            ['discard', 'Discard'],
                            ['donate', 'Donated'],
                            ...(module === 'et' ? ([['donateResearch', 'Donated for Research']] as const) : []),
                          ] as const
                        ).map(([key, label]) => (
                          <div key={key} className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-center">
                            <div className="text-[10px] font-bold uppercase text-slate-500 truncate">{label}</div>
                            <div className="font-mono text-sm font-extrabold text-slate-900">
                              {summary[key]}
                            </div>
                          </div>
                        ))}
                      </div>
                      <label className={labelCls}>
                        Summary Remark
                        <input
                          value={summary.remark}
                          onChange={(e) => setSummary((s) => ({ ...s, remark: e.target.value }))}
                          placeholder="Transfer summary remark..."
                          className={inputCls}
                        />
                      </label>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 3: SUMMARY */}
              {activeTab === 'summary' && (
                <div className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-white p-3 md:grid-cols-2 xl:grid-cols-4">
                  <label className={labelCls}>
                    {module === 'et' ? 'ET Date' : 'BT Date'}
                    <input
                      type="date"
                      value={summary.etDate}
                      onChange={(e) => setSummary((s) => ({ ...s, etDate: e.target.value }))}
                      className={inputCls}
                    />
                  </label>
                  {(
                    [
                      ['transfer', 'Transfer'],
                      ['freeze', 'Freeze'],
                      ['blastocyst', 'Keep For Blastocyst'],
                      ['stuck', 'Stuck'],
                      ['discard', 'Discard'],
                      ['donate', 'Donated'],
                      ...(module === 'et' ? ([['donateResearch', 'Donated for Research']] as const) : []),
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} className={labelCls}>
                      {label}
                      <input
                        type="number"
                        value={summary[key]}
                        onChange={(e) => setSummary((s) => ({ ...s, [key]: Number(e.target.value) || 0 }))}
                        className={inputCls}
                      />
                    </label>
                  ))}
                  <label className={`${labelCls} md:col-span-2 xl:col-span-4`}>
                    Summary Remark
                    <textarea
                      value={summary.remark}
                      onChange={(e) => setSummary((s) => ({ ...s, remark: e.target.value }))}
                      rows={3}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                  </label>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-indigo-600 hover:bg-indigo-700 px-5 py-2 text-xs font-bold text-white shadow-xs disabled:opacity-60"
                >
                  {saving ? 'Saving…' : isUpdate ? `Update ${module.toUpperCase()}` : `Submit ${module.toUpperCase()}`}
                </button>
                <button
                  type="button"
                  onClick={cancel}
                  className="rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-5 py-2 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
              </div>
            </form>
          </>
        )}

        {/* SMART CRYO LOCATION COORDINATES MODAL */}
        <CryoLocationModal
          isOpen={showLocModal && locRowIndex !== null}
          onClose={() => setShowLocModal(false)}
          title={`Cryo Location Coordinates · Row #${(locRowIndex ?? 0) + 1}`}
          subtitle={`Assign storage location for ${gridRows[locRowIndex ?? 0]?.source || 'embryo'}`}
          initialLocation={locRowIndex !== null ? gridRows[locRowIndex]?.location || '' : ''}
          existingLocations={gridRows.map((r) => r.location || '')}
          onApply={handleApplyLocation}
        />
      </ModuleCard>
    </PatientRequired>
  );
}
