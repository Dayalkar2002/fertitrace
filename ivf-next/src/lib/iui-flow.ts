import type { IuiAnalysisData, IuiFollicleReading } from '@/lib/types/iui';

export interface IuiIndicationFlow {
  summaryKey: 'SQA' | 'HSA' | '0' | '1' | 'NONE';
  popupIndicationKey: string | null;
  popupTypeValue: 0 | 1 | 2;
  lockAnalysis: boolean;
  analysisNeeded: boolean;
  isDouble: boolean;
  isThaw: boolean;
  isDonor: boolean;
  spermIdKey: 'Husband' | 'Donor' | null;
  semenTypeKey: 'Fresh' | 'Frozen' | null;
  idLocationNeeded: boolean;
}

export function resolveIuiIndicationFlow(uterusIndicationText: string): IuiIndicationFlow {
  const flow: IuiIndicationFlow = {
    summaryKey: '0',
    popupIndicationKey: 'IUI',
    popupTypeValue: 2,
    lockAnalysis: true,
    analysisNeeded: true,
    isDouble: false,
    isThaw: false,
    isDonor: false,
    spermIdKey: 'Husband',
    semenTypeKey: 'Fresh',
    idLocationNeeded: true,
  };

  const raw = (uterusIndicationText || '').trim();
  if (!raw || raw === '0' || /select/i.test(raw)) {
    return {
      ...flow,
      lockAnalysis: false,
      spermIdKey: null,
      semenTypeKey: null,
      idLocationNeeded: false,
    };
  }

  const norm = raw.toUpperCase().replace(/[\s-]/g, '');

  if (norm === 'HSA' || norm.startsWith('HSA')) {
    return {
      ...flow,
      summaryKey: 'HSA',
      popupIndicationKey: 'HSA',
      popupTypeValue: 1,
      spermIdKey: 'Husband',
      semenTypeKey: 'Fresh',
      idLocationNeeded: false,
    };
  }

  if (norm === 'SQA' || norm.startsWith('SQA')) {
    return {
      ...flow,
      summaryKey: 'SQA',
      popupIndicationKey: 'SQA',
      popupTypeValue: 0,
      spermIdKey: 'Husband',
      semenTypeKey: 'Fresh',
      idLocationNeeded: false,
    };
  }

  if (norm.includes('TIC') || (norm.includes('FM') && !norm.includes('HUSBAND') && !norm.includes('DONOR'))) {
    return {
      ...flow,
      analysisNeeded: false,
      summaryKey: 'NONE',
      popupIndicationKey: null,
      spermIdKey: null,
      semenTypeKey: null,
      idLocationNeeded: false,
    };
  }

  const isDonor = norm.includes('DONOR');
  const isThaw = norm.includes('THAW') || norm.startsWith('THA');
  const isDouble = norm.includes('DOUBLE');

  return {
    ...flow,
    isDonor,
    isThaw,
    isDouble,
    summaryKey: isDouble ? '1' : '0',
    popupIndicationKey: raw,
    popupTypeValue: 2,
    spermIdKey: isDonor ? 'Donor' : 'Husband',
    semenTypeKey: isThaw || isDonor ? 'Frozen' : 'Fresh',
    idLocationNeeded: true,
  };
}

export function isFmTicLabel(text: string): boolean {
  const upper = (text || '').toUpperCase();
  if (!upper) return false;
  if (upper.includes('TIC')) return true;
  if (upper.includes('FM') && !upper.includes('HUSBAND') && !upper.includes('DONOR')) return true;
  return false;
}

export interface HsaSqaDerivedMetrics {
  totalSpermNo: string;
  immotile: string;
  tmsc: string;
  pmsc: string;
  motProg: string;
  motNonProg: string;
  motImmotile: string;
  autoAbnormalForms: string;
  autoTzi: string;
  suggestedImpression: string;
}

export function calcHsaSqaMetrics(a: Partial<IuiAnalysisData>): HsaSqaDerivedMetrics {
  const vol = Number(a.bVol) || 0;
  const conc = Number(a.bSperms) || 0;
  const totMot = Number(a.bMotility) || 0;
  const progMot = Number(a.bProgMotility) || 0;
  const g1 = parseFloat(String(a.bGrade1 || '')) || 0;
  const g2 = parseFloat(String(a.bGrade2 || '')) || 0;
  const g3 = parseFloat(String(a.bGrade3 || '')) || 0;
  const g4 = parseFloat(String(a.bGrade4 || '')) || 0;

  const totalSpermNo = vol > 0 && conc > 0 ? (vol * conc).toFixed(2) : '';
  const immotVal = Math.max(0, 100 - totMot);
  const hasTotMot = totMot > 0 || (a.bMotility !== undefined && a.bMotility !== null);
  const immotile = hasTotMot ? immotVal.toFixed(0) : '';
  const tmsc = vol > 0 && conc > 0 && totMot > 0 ? ((vol * conc * totMot) / 100.0).toFixed(2) : '';
  const pmsc = conc > 0 && progMot > 0 ? ((conc * progMot) / 100.0).toFixed(2) : '';

  const progSum = g1 + g2 + g3;
  const motProg = progSum > 0 ? progSum.toFixed(0) : progMot > 0 ? progMot.toFixed(0) : '';
  const motNonProg =
    g4 > 0 ? g4.toFixed(0) : totMot > progMot ? Math.max(0, totMot - progMot).toFixed(0) : '';
  const motImmotile = hasTotMot ? immotVal.toFixed(0) : '';

  const norm = Number(a.normomorphs1) || 0;
  let abn = parseFloat(String(a.abnormalForms || ''));
  if ((Number.isNaN(abn) || abn <= 0) && norm > 0) {
    abn = Math.max(0, 100 - norm);
  }
  const autoAbnormalForms = !Number.isNaN(abn) && abn > 0 ? String(abn) : '';

  const c = parseFloat(String(a.abnormalHeads || '')) || 0;
  const p = parseFloat(String(a.abnormalMidpieces || '')) || 0;
  const q = parseFloat(String(a.abnormalTails || '')) || 0;
  const autoTzi = !Number.isNaN(abn) && abn > 0 && (c > 0 || p > 0 || q > 0) ? ((c + p + q) / abn).toFixed(2) : '';

  let suggestedImpression = '';
  const isOligo = conc > 0 && conc < 16;
  const isAstheno = progMot > 0 && progMot < 30;
  const isTerato = norm > 0 && norm < 4;
  if (conc === 0 && vol > 0) {
    suggestedImpression = 'Azoospermia';
  } else if (isOligo && isAstheno && isTerato) {
    suggestedImpression = 'Oligo Astheno Teratospermia';
  } else if (isOligo && isAstheno) {
    suggestedImpression = 'Oligoasthenospermia';
  } else if (isOligo && !isAstheno && !isTerato) {
    suggestedImpression = 'Oligospermia';
  } else if (isAstheno && !isOligo && !isTerato) {
    suggestedImpression = 'Asthenospermia';
  } else if (isTerato && !isOligo && !isAstheno) {
    suggestedImpression = 'Teratospermia';
  } else if (conc >= 16 && progMot >= 30 && norm >= 4) {
    suggestedImpression = 'Normal Sperm Parameters';
  }

  return {
    totalSpermNo,
    immotile,
    tmsc,
    pmsc,
    motProg,
    motNonProg,
    motImmotile,
    autoAbnormalForms,
    autoTzi,
    suggestedImpression,
  };
}

export function composeFollicleSizes(
  readings: IuiFollicleReading[],
  side: 'lt' | 'rt'
): string {
  const sizes: string[] = [];
  for (const r of readings) {
    const firstStr = (side === 'lt' ? r.ltRd1 : r.rtRd1).trim();
    const secondStr = (side === 'lt' ? r.ltRd2 : r.rtRd2).trim();
    const first = parseFloat(firstStr) || 0;
    const second = parseFloat(secondStr) || 0;
    if (first === 0 && second === 0) continue;
    sizes.push(`${firstStr || '0'}X${secondStr || '0'}`);
  }
  return sizes.join(',');
}

export function parseFollicleReadingsFromRow(ltRd: string, rtRd: string): IuiFollicleReading[] {
  const split = (val: string) =>
    (val || '')
      .replace(/&nbsp;/gi, ' ')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

  const leftArr = split(ltRd);
  const rightArr = split(rtRd);
  const count = Math.max(leftArr.length, rightArr.length);
  const out: IuiFollicleReading[] = [];

  const parsePair = (raw: string): [number, number] | null => {
    if (!raw) return null;
    const parts = raw.split(/[Xx*\s]+/).filter(Boolean);
    if (parts.length < 2) return null;
    const a = parseFloat(parts[0]);
    const b = parseFloat(parts[1]);
    if (Number.isNaN(a) || Number.isNaN(b)) return null;
    return [a, b];
  };

  for (let i = 0; i < count; i++) {
    const lp = parsePair(leftArr[i] || '');
    const rp = parsePair(rightArr[i] || '');
    if (!lp && !rp) continue;
    out.push({
      ltRd1: lp ? String(lp[0]) : '0',
      ltRd2: lp ? String(lp[1]) : '0',
      ltAvg: lp ? (lp[0] + lp[1]) / 2 : 0,
      rtRd1: rp ? String(rp[0]) : '0',
      rtRd2: rp ? String(rp[1]) : '0',
      rtAvg: rp ? (rp[0] + rp[1]) / 2 : 0,
    });
  }
  return out;
}

export function cleanRichHtmlText(raw: unknown): string {
  const text = String(raw ?? '').trim();
  if (!text) return '';
  if (!/<[a-z!/][\s\S]*>/i.test(text) && !/&(?:nbsp|amp|lt|gt|quot|#39);/i.test(text)) {
    return text;
  }
  return text
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<(div|p|h[1-6]|li|tr)[\s>]/gi, '\n$&')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(div|p|h[1-6]|li|tr)>/gi, '\n')
    .replace(/<o:p>[\s\S]*?<\/o:p>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function createEmptyAnalysis(defaultDate: string): IuiAnalysisData {
  return {
    iuiaId: 0,
    indicationId: 0,
    indicationName: '',
    collProbId: 0,
    collProbName: '',
    contaminationId: 0,
    contaminationName: '',
    spermId: 0,
    spermName: '',
    semenType: 'Fresh',
    freezingId: '',
    frozenDate: '',
    abstinence: 0,
    labOptId: 0,
    labOptName: '',
    mtdId: 0,
    mtdName: '',
    date: defaultDate,
    validTillDate: defaultDate,
    appId: 0,
    colId: 0,
    viscoId: 0,
    normomorphs1: 0,
    normomorphs2: 100,
    liqId: 0,
    timeOfLiq: '',
    agglutination: '',
    antibodies: '',
    frucId: 0,
    linId: 0,
    linName: '',
    velocity: 0,
    ph: 0,
    bVol: 0,
    bSperms: 0,
    bMotility: 0,
    bProgMotility: 0,
    bGrade1: '',
    bGrade2: '',
    bGrade3: '',
    bGrade4: '',
    bWbc: 0,
    bRbc: 0,
    bECell: 0,
    bRCell: 0,
    bRecovery: '',
    bHams: false,
    aVol: 0,
    aSperms: 0,
    aMotility: 0,
    aProgMotility: 0,
    aGrade1: '',
    aGrade2: '',
    aGrade3: '',
    aGrade4: '',
    aLinearityId: '0',
    s24Hr: 0,
    s48Hr: 0,
    type: 2,
    whereToUse: 'IUI',
    abnormalForms: '',
    abnormalHeads: '',
    abnormalMidpieces: '',
    abnormalTails: '',
    excessCytoplasm: '',
    tzi: '',
    impression: '',
    microscopicImage: '',
    microscopicImage24: '',
    microscopicImage48: '',
    mediaUsed: '',
    mediaLotNo: '',
    washes: '1',
    centrifugation: '300 g for 10 min',
    finalSuitable: 'Yes',
    finalDecidedBy: '',
    remarks: '',
  };
}
