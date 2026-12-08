'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useAuth } from '@/contexts/auth-context';
import { usePatient } from '@/contexts/patient-context';
import { decodeFertiTraceQR, labelUsesLinearBarcode, resolveConsumableName } from '@/lib/fertitrace-qr';
import { apiValidateQRScan } from '@/lib/services/fertitrace-qr';
import { validateCryoScanApi, type CryoMatchRow } from '@/lib/services/cryonavigation';
import { FertiTraceQRCode } from '@/components/common/fertitrace-qr-code';
import { FertiTraceBarcode } from '@/components/common/fertitrace-barcode';
import {
  FERTITRACE_LABEL_SIZES,
  type FertiTraceQRRecord,
  type FertiTraceVerificationResult,
} from '@/lib/types/fertitrace-qr';

interface CardScan {
  kind: 'card';
  raw: string;
  uid: string;
  uhid?: string;
  name?: string;
  partner?: string;
  bloodGroup?: string;
  expiry?: string;
  scannedAt: string;
}

interface SpecimenScan {
  kind: 'specimen';
  raw: string;
  result: FertiTraceVerificationResult;
  message: string;
  record?: FertiTraceQRRecord;
  scannedAt: string;
}

interface CryoScan {
  kind: 'cryo';
  raw: string;
  status: 'OK' | 'MISMATCH' | 'SELECT';
  message: string;
  matches: CryoMatchRow[];
  verified?: CryoMatchRow;
  scannedAt: string;
}

type ScanResult = CardScan | SpecimenScan | CryoScan;

interface HistoryEntry {
  id: string;
  code: string;
  label: string;
  ok: boolean;
  time: string;
  snapshot: ScanResult;
}

const KNOWN_CARDS: Record<string, { name: string; partner?: string; bloodGroup?: string; expiry?: string }> = {
  'PT-004': {
    name: 'Farah Mohammed Khan',
    partner: 'Mohammed Shaikh',
    bloodGroup: 'B +ve',
    expiry: '2027-09-01',
  },
  'PT-001': {
    name: 'Anita Rajesh Patel',
    partner: 'Rajesh Patel',
    bloodGroup: 'O +ve',
    expiry: '2027-08-15',
  },
};

function parseCardScan(raw: string, scannedAt: string): CardScan | null {
  const text = raw.trim();
  if (text.startsWith('FT-WITNESS|')) {
    const fields: Record<string, string> = {};
    text.split('|').slice(1).forEach((part) => {
      const splitAt = part.indexOf(':');
      if (splitAt > 0) fields[part.slice(0, splitAt)] = decodeURIComponent(part.slice(splitAt + 1));
    });
    return {
      kind: 'card',
      raw: text,
      uid: fields.UID || text,
      uhid: fields.UHID,
      name: fields.NAME,
      partner: fields.PARTNER,
      expiry: fields.EXP,
      scannedAt,
    };
  }
  if (text.startsWith('FTC|')) {
    const [, uhid, uid] = text.split('|');
    const known = uhid ? KNOWN_CARDS[uhid.toUpperCase()] : undefined;
    return {
      kind: 'card',
      raw: text,
      uid: uid || text,
      uhid,
      name: known?.name,
      partner: known?.partner,
      bloodGroup: known?.bloodGroup,
      expiry: known?.expiry,
      scannedAt,
    };
  }
  if (/^FT-(RFID|EMB|DOC|LAB|DNR)-/i.test(text)) {
    return { kind: 'card', raw: text, uid: text, scannedAt };
  }
  return null;
}

function playTone(ok: boolean, enabled: boolean) {
  if (!enabled || typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = ok ? 'sine' : 'sawtooth';
    osc.frequency.value = ok ? 880 : 220;
    gain.gain.setValueAtTime(0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + (ok ? 0.22 : 0.45));
    osc.start();
    osc.stop(ctx.currentTime + (ok ? 0.25 : 0.5));
  } catch {
    // The TC22 may block audio until the first tap.
  }
}

function getInitials(name?: string): string {
  if (!name) return 'FT';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'FT';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function formatCryoSegments(raw?: string): { tag: string; val: string }[] {
  if (!raw) return [];
  const labelMap: Record<string, string> = {
    CC: 'Tank / Canister',
    C: 'Cane',
    GO: 'Goblet',
    VE: 'Visotube Ext',
    VI: 'Visotube',
    ST: 'Straw Color',
    CH: 'Chamber',
    U: 'Unit',
  };
  return raw
    .split('/')
    .map((seg) => seg.trim())
    .filter(Boolean)
    .map((seg) => {
      const idx = seg.indexOf('-');
      if (idx > 0) {
        const prefix = seg.slice(0, idx).toUpperCase();
        return { tag: labelMap[prefix] || prefix, val: seg.slice(idx + 1).trim() };
      }
      return { tag: 'Zone', val: seg };
    });
}

function statusBadgeTone(status?: string) {
  switch (status) {
    case 'CRYOPRESERVED':
      return 'bg-sky-50 text-sky-700 border-sky-200';
    case 'IN_PROCESS':
    case 'ACTIVE':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'THAWED':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'TRANSFERRED':
    case 'DISPOSED':
    case 'CANCELLED':
      return 'bg-rose-50 text-rose-700 border-rose-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

function specimenTypeTone(type?: string) {
  switch ((type || '').toUpperCase()) {
    case 'EMBRYO':
      return 'bg-purple-100 text-[#6345A6] border-purple-200';
    case 'OOCYTE':
    case 'OOCYTES':
      return 'bg-pink-50 text-pink-700 border-pink-200';
    case 'SEMEN':
      return 'bg-cyan-50 text-cyan-800 border-cyan-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

function MetaTile({
  label,
  value,
  sub,
  mono,
}: {
  label: string;
  value?: string;
  sub?: string;
  mono?: boolean;
}) {
  return (
    <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3">
      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{label}</div>
      <div className={`mt-1 text-sm font-bold text-slate-900 truncate ${mono ? 'font-mono' : ''}`}>
        {value || '—'}
      </div>
      {sub && <div className="mt-0.5 text-[11px] font-medium text-slate-500 truncate">{sub}</div>}
    </div>
  );
}

const SAMPLE_CODES = [
  { label: 'Dish QR', code: 'SP000789' },
  { label: 'Straw Barcode', code: '56101041220BA52C9GOBLVERDVIBLSTBR' },
  { label: 'Patient Card', code: 'FTC|PT-004|FT-RFID-8842-9901' },
];

export default function ScanValidatePage() {
  const { user, token } = useAuth();
  const { selectedPatient } = usePatient();
  const searchParams = useSearchParams();
  const inputRef = useRef<HTMLInputElement>(null);
  const lastAuto = useRef('');

  const [scanValue, setScanValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ScanResult | null>(null);
  const [errorText, setErrorText] = useState('');
  const [soundOn, setSoundOn] = useState(true);
  const [matchActivePatient, setMatchActivePatient] = useState(false);
  const [history, setHistory] = useState<HistoryEntry[]>([]);

  useEffect(() => {
    inputRef.current?.focus();
  }, [result, busy]);

  useEffect(() => {
    const code = searchParams.get('code')?.trim();
    if (!code || !user || lastAuto.current === code) return;
    lastAuto.current = code;
    void lookup(code);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, user]);

  function pushHistory(code: string, label: string, okFlag: boolean, snapshot: ScanResult, time: string) {
    setHistory((prev) => [
      { id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, code, label, ok: okFlag, time, snapshot },
      ...prev.filter((h) => h.code !== code).slice(0, 5),
    ]);
  }

  async function lookup(rawInput: string) {
    const raw = rawInput.trim();
    if (!raw || busy) return;
    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    setBusy(true);
    setErrorText('');
    setScanValue('');

    const card = parseCardScan(raw, nowTime);
    if (card) {
      setResult(card);
      pushHistory(card.uid, card.name || card.uhid || 'Smart Card', true, card, nowTime);
      playTone(true, soundOn);
      setBusy(false);
      return;
    }

    try {
      const scannedBy = user?.userName || 'TC22';
      const expectedPatientUhid =
        matchActivePatient && selectedPatient ? selectedPatient.uhid || selectedPatient.name : undefined;

      const response = await apiValidateQRScan({
        scannedCode: raw,
        expectedPatientUhid,
        workstationId: 'TC22',
        scannedBy,
      });

      if (response.record || response.result !== 'MISMATCH') {
        const nextRes: SpecimenScan = {
          kind: 'specimen',
          raw,
          result: response.result,
          message: response.message,
          record: response.record,
          scannedAt: nowTime,
        };
        setResult(nextRes);
        pushHistory(
          response.record?.specimenId || raw,
          response.record?.patientName || response.record?.caseId || raw,
          response.isMatch,
          nextRes,
          nowTime
        );
        playTone(response.isMatch, soundOn);
        return;
      }

      if (token) {
        try {
          const cryo = await validateCryoScanApi(
            token,
            raw,
            matchActivePatient && selectedPatient?.id ? selectedPatient.id : undefined
          );
          if (cryo.status === 'OK' || cryo.status === 'SELECT' || cryo.matches.length > 0) {
            const nextCryo: CryoScan = {
              kind: 'cryo',
              raw,
              status: cryo.status,
              message: cryo.message,
              matches: cryo.matches,
              verified: cryo.verifiedMatch,
              scannedAt: nowTime,
            };
            setResult(nextCryo);
            const firstMatch = cryo.verifiedMatch || cryo.matches[0];
            pushHistory(raw, firstMatch?.patName || 'Cryo Match', cryo.status !== 'MISMATCH', nextCryo, nowTime);
            playTone(cryo.status !== 'MISMATCH', soundOn);
            return;
          }
        } catch {
          // Cryo lookup is a fallback. The FertiTrace result still stands.
        }
      }

      const decoded = decodeFertiTraceQR(raw);
      const mismatchRes: SpecimenScan = {
        kind: 'specimen',
        raw,
        result: 'MISMATCH',
        message: response.message,
        scannedAt: nowTime,
        record:
          decoded.success && decoded.data
            ? {
                qrId: '',
                qrString: raw,
                systemCode: 'FT',
                qrVersion: 'V1',
                clinicId: decoded.data.clinicId,
                caseId: decoded.data.caseId,
                cycleId: decoded.data.cycleId,
                specimenId: decoded.data.specimenId,
                specimenType: decoded.data.specimenType,
                containerType: decoded.data.containerType,
                containerUnitNo: decoded.data.unitNo,
                compactCode: '',
                labelSize: '',
                checksum: decoded.data.signature,
                status: 'ACTIVE',
                isPreassigned: false,
                createdBy: '',
                createdAt: decoded.data.createdAt,
              }
            : undefined,
      };
      setResult(mismatchRes);
      pushHistory(raw, 'Unregistered Code', false, mismatchRes, nowTime);
      playTone(false, soundOn);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Scan could not be checked.';
      setErrorText(message);
      playTone(false, soundOn);
    } finally {
      setBusy(false);
      window.setTimeout(() => inputRef.current?.focus(), 40);
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void lookup(scanValue);
  }

  const ok =
    result?.kind === 'card' ||
    (result?.kind === 'specimen' && result.result === 'MATCH_OK') ||
    (result?.kind === 'cryo' && result.status === 'OK');
  const blocked =
    (result?.kind === 'specimen' && (result.result === 'BLOCKED' || result.result === 'MISMATCH')) ||
    (result?.kind === 'cryo' && result.status === 'MISMATCH');

  const symbol =
    result?.kind === 'specimen'
      ? result.record && labelUsesLinearBarcode(result.record.containerType, result.record.labelSize)
        ? result.record.compactCode || result.raw
        : result.raw
      : result?.kind === 'card'
        ? result.uid
        : result?.raw || '';

  const showBarcode =
    result?.kind === 'card' ||
    (result?.kind === 'specimen' &&
      !!result.record &&
      labelUsesLinearBarcode(result.record.containerType, result.record.labelSize)) ||
    result?.kind === 'cryo';

  const statusHeadline = (() => {
    if (!result) return '';
    if (result.kind === 'card') return 'SMART CARD VERIFIED';
    if (result.kind === 'specimen') {
      if (result.result === 'MATCH_OK') return 'VERIFIED · MATCH OK';
      if (result.result === 'BLOCKED') return 'BLOCKED · CONTAINER CLOSED';
      if (result.result === 'OVERRIDE') return 'SUPERVISOR OVERRIDE';
      return 'MISMATCH ALERT';
    }
    if (result.status === 'OK') return 'CRYO LOCATION MATCHED';
    if (result.status === 'SELECT') return 'MULTIPLE MATCHES · SELECT ONE';
    return 'CRYO MISMATCH ALERT';
  })();

  const labelSizeDef =
    result?.kind === 'specimen' && result.record?.labelSize
      ? FERTITRACE_LABEL_SIZES.find((s) => s.key === result.record?.labelSize)
      : undefined;

  const cryoSegments =
    result?.kind === 'specimen' ? formatCryoSegments(result.record?.storageLocation) : [];

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 pb-10">
      {/* Compact Top Scanner Bar — always accessible without pushing results off-screen */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#6345A6] to-indigo-700 text-white shadow-xs">
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M3 7V5a2 2 0 0 1 2-2h2" />
                <path d="M17 3h2a2 2 0 0 1 2 2v2" />
                <path d="M21 17v2a2 2 0 0 1-2 2h-2" />
                <path d="M7 21H5a2 2 0 0 1-2-2v-2" />
                <line x1="7" y1="12" x2="17" y2="12" />
              </svg>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base sm:text-lg font-black tracking-tight text-slate-900">
                  Scan &amp; Validate
                </h1>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  TC22 Ready
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                Scan any dish QR, straw barcode, or patient smart card to open instant witness verification.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {selectedPatient && (
              <button
                type="button"
                onClick={() => setMatchActivePatient((v) => !v)}
                className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition ${
                  matchActivePatient
                    ? 'border-[#6345A6] bg-purple-50 text-[#6345A6]'
                    : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                }`}
              >
                {matchActivePatient
                  ? `Lock: ${selectedPatient.name}`
                  : `Verify vs ${selectedPatient.name.split(' ')[0]}`}
              </button>
            )}

            <button
              type="button"
              onClick={() => setSoundOn((s) => !s)}
              className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition ${
                soundOn
                  ? 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  : 'border-amber-200 bg-amber-50 text-amber-800'
              }`}
            >
              {soundOn ? '🔊 Sound On' : '🔇 Muted'}
            </button>

            {result && (
              <button
                type="button"
                onClick={() => {
                  setResult(null);
                  setErrorText('');
                  inputRef.current?.focus();
                }}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-600 hover:bg-slate-50"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        {/* Scanner Form Row */}
        <form onSubmit={onSubmit} className="mt-3 flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <input
              id="tc22-scan"
              ref={inputRef}
              value={scanValue}
              onChange={(event) => setScanValue(event.target.value)}
              autoComplete="off"
              autoFocus
              placeholder="Scan barcode / QR or type code and press Enter…"
              className="w-full rounded-xl border-2 border-[#6345A6]/80 bg-purple-50/30 px-3.5 py-2.5 text-sm font-bold text-slate-900 outline-none focus:border-[#6345A6] focus:bg-white placeholder:font-medium placeholder:text-slate-400"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="rounded-xl bg-[#6345A6] hover:bg-[#533790] px-5 py-2.5 text-xs font-bold text-white shadow-xs transition disabled:opacity-50 shrink-0"
          >
            {busy ? 'Checking…' : 'Validate Code'}
          </button>
        </form>

        {/* Quick Desk Samples (compact inline pills) */}
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-1">
            Test Codes:
          </span>
          {SAMPLE_CODES.map((sample) => (
            <button
              key={sample.code}
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => void lookup(sample.code)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:border-[#6345A6]/40 hover:bg-purple-50/60 px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition"
            >
              <span className="font-bold text-[#6345A6]">{sample.label}</span>
              <span className="hidden sm:inline font-mono text-[10px] text-slate-400">
                {sample.code.length > 18 ? `${sample.code.slice(0, 14)}…` : sample.code}
              </span>
            </button>
          ))}
        </div>

        {errorText && (
          <div className="mt-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700">
            {errorText}
          </div>
        )}
      </div>

      {/* Empty Idle State */}
      {!result && (
        <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-white/70 px-6 py-14 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-purple-50 text-[#6345A6] border border-purple-100">
            <svg className="h-7 w-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
              <path d="M3 7V5a2 2 0 0 1 2-2h2" />
              <path d="M17 3h2a2 2 0 0 1 2 2v2" />
              <path d="M21 17v2a2 2 0 0 1-2 2h-2" />
              <path d="M7 21H5a2 2 0 0 1-2-2v-2" />
              <rect x="7" y="7" width="4" height="4" />
              <rect x="13" y="7" width="4" height="4" />
              <rect x="7" y="13" width="4" height="4" />
              <path d="M13 13h4v4h-4z" />
            </svg>
          </div>
          <h2 className="mt-3 text-base font-black text-slate-800">Waiting for Scan</h2>
          <p className="mt-1 text-xs text-slate-500 max-w-sm mx-auto">
            Point the TC22 scanner at any printed dish QR, vitrification straw barcode, or patient smart card. Details appear here automatically.
          </p>
        </div>
      )}

      {/* POST-SCAN RESULT WORKSPACE */}
      {result && (
        <div className="space-y-4 animate-in fade-in slide-in-from-bottom-2 duration-200">
          {/* 1. Verdict Banner */}
          <div
            className={`rounded-2xl border p-4 shadow-xs flex flex-wrap items-center justify-between gap-3 ${
              ok
                ? 'border-emerald-300 bg-gradient-to-r from-emerald-600 to-teal-600 text-white'
                : blocked
                  ? 'border-rose-400 bg-gradient-to-r from-rose-600 to-red-700 text-white'
                  : 'border-amber-300 bg-gradient-to-r from-amber-500 to-orange-500 text-white'
            }`}
          >
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/20 backdrop-blur-xs text-xl font-black">
                {ok ? '✓' : blocked ? '✕' : '!'}
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm sm:text-base font-black tracking-wide uppercase">
                    {statusHeadline}
                  </span>
                  <span className="rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider">
                    TC22 · {result.scannedAt}
                  </span>
                </div>
                <p className="mt-0.5 text-xs sm:text-sm font-medium text-white/90">
                  {result.kind === 'card'
                    ? `Patient identity card read for ${result.name || result.uhid || result.uid}.`
                    : result.message}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setScanValue('');
                inputRef.current?.focus();
              }}
              className="rounded-xl bg-white/20 hover:bg-white/30 px-3.5 py-2 text-xs font-bold text-white transition shrink-0"
            >
              Ready for Next Scan →
            </button>
          </div>

          {/* 2. Two-Column Clinical Identity & Code Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Left Column: Patient & Specimen Details (8 cols) */}
            <div className="lg:col-span-8 space-y-4">
              {/* Patient / Holder Identity Hero */}
              <div className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
                  <div className="flex items-center gap-3.5">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#6345A6] to-indigo-700 text-sm font-black text-white shadow-xs">
                      {result.kind === 'card'
                        ? getInitials(result.name || result.uhid)
                        : result.kind === 'specimen'
                          ? getInitials(result.record?.patientName || result.record?.caseId)
                          : getInitials(result.verified?.patName || result.matches[0]?.patName)}
                    </div>
                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        {result.kind === 'card' ? 'Cardholder Identity' : 'Patient & Case Identity'}
                      </div>
                      <h2 className="text-lg font-black text-slate-900 leading-tight">
                        {result.kind === 'card'
                          ? result.name || 'Registered Patient Card'
                          : result.kind === 'specimen'
                            ? result.record?.patientName || result.record?.caseId || 'Unknown Patient'
                            : result.verified?.patName || result.matches[0]?.patName || 'Unknown Record'}
                      </h2>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        {result.kind === 'card' && result.partner && (
                          <span>
                            Partner: <strong className="text-slate-700">{result.partner}</strong>
                          </span>
                        )}
                        {result.kind === 'card' && result.uhid && (
                          <span className="font-mono font-bold text-[#6345A6]">UHID: {result.uhid}</span>
                        )}
                        {result.kind === 'specimen' && result.record && (
                          <>
                            {result.record.patientUhid && (
                              <span className="font-mono font-bold text-[#6345A6]">
                                {result.record.patientUhid}
                              </span>
                            )}
                            <span className="text-slate-300">•</span>
                            <span className="font-mono font-semibold text-slate-700">
                              Case {result.record.caseId}
                            </span>
                            <span className="text-slate-300">•</span>
                            <span className="font-mono font-semibold text-slate-700">
                              Cycle {result.record.cycleId}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Lifecycle / Specimen Pill */}
                  <div className="flex items-center gap-2">
                    {result.kind === 'specimen' && result.record && (
                      <>
                        <span
                          className={`rounded-full border px-2.5 py-1 text-[11px] font-bold ${specimenTypeTone(
                            result.record.specimenType
                          )}`}
                        >
                          {result.record.specimenType}
                        </span>
                        <span
                          className={`rounded-full border px-2.5 py-1 text-[11px] font-bold ${statusBadgeTone(
                            result.record.status
                          )}`}
                        >
                          {result.record.status}
                        </span>
                      </>
                    )}
                    {result.kind === 'card' && (
                      <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700">
                        ACTIVE CARD
                      </span>
                    )}
                  </div>
                </div>

                {/* Metadata Tile Grid */}
                {result.kind === 'specimen' && result.record && (
                  <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    <MetaTile label="Specimen ID" value={result.record.specimenId} mono />
                    <MetaTile
                      label="Container & Unit"
                      value={`${resolveConsumableName(result.record.containerType)}`}
                      sub={`Unit #${result.record.containerUnitNo}`}
                    />
                    <MetaTile label="Procedure" value={result.record.procedureName || 'IVF'} />
                    <MetaTile
                      label="Label Format"
                      value={labelSizeDef ? labelSizeDef.name : result.record.labelSize || 'Standard'}
                      sub={labelSizeDef?.desc}
                    />
                    <MetaTile label="Clinic / Site" value={result.record.clinicId} mono />
                    <MetaTile
                      label="Registered By"
                      value={result.record.createdBy || 'Lab Staff'}
                      sub={result.record.isPreassigned ? 'Pre-assigned vendor tag' : 'System V1 QR'}
                    />
                  </div>
                )}

                {result.kind === 'card' && (
                  <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    <MetaTile label="Card RFID / UID" value={result.uid} mono />
                    <MetaTile label="Patient UHID" value={result.uhid || '—'} mono />
                    <MetaTile label="Valid Until" value={result.expiry || 'Active'} mono />
                    {result.bloodGroup && <MetaTile label="Blood Group" value={result.bloodGroup} />}
                    {result.partner && <MetaTile label="Spouse / Partner" value={result.partner} />}
                    <MetaTile label="Workstation" value="TC22 Handheld" />
                  </div>
                )}

                {result.kind === 'cryo' && (
                  <div className="mt-4 space-y-2">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      {result.verified ? 'Confirmed Cryo Specimen' : 'Matching Specimens in Zone (Tap to Confirm)'}
                    </div>
                    {(result.verified ? [result.verified] : result.matches).map((match) => (
                      <button
                        key={`${match.patId}-${match.cycId}-${match.location}`}
                        type="button"
                        onClick={() => {
                          setResult({
                            ...result,
                            status: 'OK',
                            verified: match,
                            message: `${match.patName} · ${match.location}`,
                          });
                          playTone(true, soundOn);
                        }}
                        className={`w-full rounded-xl border p-3 text-left transition flex items-center justify-between gap-3 ${
                          result.verified?.cycId === match.cycId && result.verified?.location === match.location
                            ? 'border-emerald-400 bg-emerald-50/70'
                            : 'border-slate-200 bg-slate-50 hover:border-[#6345A6] hover:bg-purple-50/40'
                        }`}
                      >
                        <div>
                          <div className="text-sm font-black text-slate-900">{match.patName}</div>
                          <div className="text-xs text-slate-600">
                            {match.cycleType} · <span className="font-mono font-semibold">{match.cycId}</span>
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-xs font-mono font-bold text-[#6345A6]">
                            {match.location || 'No Location'}
                          </div>
                          <div className="text-[10px] text-slate-400">Tap to confirm</div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                {/* Cryo Tank Coordinate Visual Breakdown */}
                {cryoSegments.length > 0 && (
                  <div className="mt-4 rounded-xl border border-sky-200/80 bg-sky-50/50 p-3.5">
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-sky-900">
                        ❄️ LN₂ Cryo Storage Coordinates
                      </span>
                      <span className="font-mono text-[11px] font-bold text-sky-700">
                        {result.kind === 'specimen' ? result.record?.storageLocation : ''}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {cryoSegments.map((seg, i) => (
                        <div
                          key={`${seg.tag}-${i}`}
                          className="rounded-lg border border-sky-200 bg-white px-2.5 py-1.5 text-xs"
                        >
                          <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400 block">
                            {seg.tag}
                          </span>
                          <span className="font-mono font-black text-slate-900">{seg.val}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Right Column: Visual Barcode / QR + Actions (4 cols) */}
            <div className="lg:col-span-4 space-y-4">
              <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs space-y-3">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    {showBarcode ? 'Code 128 Barcode' : 'FertiTrace V1 QR'}
                  </span>
                  {result.kind === 'specimen' && result.record?.checksum && (
                    <span className="rounded-md bg-purple-50 border border-purple-200 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#6345A6]">
                      {result.record.checksum}
                    </span>
                  )}
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex flex-col items-center justify-center">
                  {showBarcode ? (
                    <div className="w-full h-16 bg-white rounded-lg p-1.5 border border-slate-200">
                      <FertiTraceBarcode value={symbol} />
                    </div>
                  ) : (
                    <div className="rounded-xl bg-white p-2 border border-slate-200 shadow-2xs">
                      <FertiTraceQRCode value={symbol} size={112} />
                    </div>
                  )}
                  <div className="mt-2 w-full break-all text-center font-mono text-[10px] font-bold text-slate-600">
                    {symbol}
                  </div>
                </div>

                {result.kind === 'specimen' && result.record?.compactCode && (
                  <div className="rounded-xl bg-slate-50 px-3 py-2 border border-slate-200/70">
                    <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                      Compact Alphanumeric ID
                    </div>
                    <div className="mt-0.5 font-mono text-xs font-black text-slate-800 break-all">
                      {result.record.compactCode}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-2 pt-1">
                  <Link
                    href="/label-printing"
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 py-2 text-xs font-bold text-slate-700 transition"
                  >
                    <span>🏷️</span>
                    <span>Label Printing</span>
                  </Link>
                  <Link
                    href="/cryonavigation"
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-purple-200 bg-purple-50 hover:bg-purple-100/70 py-2 text-xs font-bold text-[#6345A6] transition"
                  >
                    <span>🧭</span>
                    <span>Cryonavigation Console</span>
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Session Scan Trail */}
      {history.length > 0 && (
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Recent Scans This Session
            </span>
            <span className="text-[10px] font-semibold text-slate-400">Tap any row to reopen</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {history.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setResult(item.snapshot)}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 hover:bg-purple-50/50 hover:border-[#6345A6]/40 px-3 py-2 text-left transition"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                      item.ok ? 'bg-emerald-500' : 'bg-rose-500'
                    }`}
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-800 truncate">{item.label}</div>
                    <div className="font-mono text-[10px] text-slate-500 truncate">{item.code}</div>
                  </div>
                </div>
                <span className="text-[10px] font-mono text-slate-400 shrink-0">{item.time}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
