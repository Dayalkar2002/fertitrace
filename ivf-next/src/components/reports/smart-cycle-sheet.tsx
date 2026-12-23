'use client';

import type { ReactNode } from 'react';
import './smart-sheet.css';
import { fieldDate, val } from '@/components/reports/clinical-report';
import type { ArtCycleTypeIndex, ReportRow } from '@/lib/types/reports';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const STRAW_COLOURS: Record<string, { name: string; color: string }> = {
  BL: { name: 'Blue', color: '#0000ff' },
  PK: { name: 'Pink', color: '#ffc0cb' },
  BK: { name: 'Black', color: '#000000' },
  BR: { name: 'Brown', color: '#a52a2a' },
  GN: { name: 'Green', color: '#008000' },
  RD: { name: 'Red', color: '#ff0000' },
  WT: { name: 'White', color: '#ffffff' },
  YL: { name: 'Yellow', color: '#ffff00' },
  GY: { name: 'Gray', color: '#808080' },
  OR: { name: 'Orange', color: '#ffa500' },
  VT: { name: 'Violet', color: '#ee82ee' },
  CR: { name: 'Crimson', color: '#dc143c' },
  MR: { name: 'Maroon', color: '#800000' },
  OL: { name: 'Olive', color: '#808000' },
  LM: { name: 'Lime', color: '#00ff00' },
  AQ: { name: 'Aqua', color: '#00ffff' },
  GD: { name: 'Gold', color: '#ffd700' },
  SL: { name: 'Silver', color: '#c0c0c0' },
  FU: { name: 'Fuchsia', color: '#ff00ff' },
  TL: { name: 'Teal', color: '#008080' },
};

function show(value: string): string {
  const text = value.trim();
  return text || '-';
}

function showNum(value: string): string {
  const text = value.trim();
  if (!text) return '-';
  const amount = Number(text);
  if (!Number.isNaN(amount) && amount === Math.trunc(amount)) return String(Math.trunc(amount));
  return text;
}

function formatAge(value: string): string {
  const age = value.trim();
  if (!age) return '-';
  const num = Number(age);
  if (!Number.isNaN(num) && num <= 0) return '-';
  return /year/i.test(age) ? age : `${age} years`;
}

function formatSmartDateTime(row: ReportRow | undefined, ...keys: string[]): string {
  const raw = val(row, ...keys).trim();
  if (!raw) return '-';
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return raw;
  const base = `${String(date.getDate()).padStart(2, '0')}-${MONTHS[date.getMonth()]}-${String(date.getFullYear()).slice(-2)}`;
  const h = date.getHours();
  const m = date.getMinutes();
  if (h === 0 && m === 0) return base;
  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return `${base} ${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${ampm}`;
}

function formatDonorDate(raw: string): string {
  const text = raw.trim();
  if (!text) return 'NA';
  const d = new Date(text);
  if (Number.isNaN(d.getTime())) return text;
  return `${String(d.getDate()).padStart(2, '0')}/${MONTHS[d.getMonth()]}/${d.getFullYear()}`;
}

function plain(raw: string): string {
  return raw
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr)>/gi, '\n')
    .replace(/<\/td>/gi, ' | ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\r/g, '');
}

function linesOf(raw: string): string[] {
  return plain(raw)
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

function medRows(raw: string): Array<{ med: string; dose: string; schedule: string }> {
  const items: string[] = [];
  for (const line of linesOf(raw)) {
    const prev = items[items.length - 1] || '';
    const continuation =
      items.length > 0 &&
      (/^(\d+(\.\d+)?\s*(?:OD|BD|TDS|QID|HS|IU|mg|mcg|SC|IM|Daily|ml)|OD\b|BD\b|TDS\b|QID\b|HS\b|1BD|2BD|1OD|2OD)/i.test(line) ||
        /^(from|till|to|given|on|at|inserted|daily)\b/i.test(line) ||
        /^\d{1,2}[\/\-.]\d{1,2}([\/\-.]\d{2,4})?/.test(line) ||
        /^(\d{1,2}[:.]\d{2}\s*(?:AM|PM)?|AM\b|PM\b)/i.test(line) ||
        /\b(from|till|to|given|on|at|tab\.|inj\.|cap\.|sachet)$/i.test(prev) ||
        (!/^(Tab|Inj|Cap|Sachet|Syp|Gel|Supp|Drops|\d+\.)/i.test(line) && !/\b(from|given|till)\b/i.test(prev)));
    if (continuation) items[items.length - 1] = `${prev} ${line}`.trim();
    else items.push(line);
  }

  return items.map((item) => {
    let med = item.replace(/^\d+[\.\)\-]\s*/, '');
    let schedule = '';
    const when = med.search(/\b(from|given|till|inserted\s+in|start)\b/i);
    const dated = med.search(/\b\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}\b/);
    const cut = when >= 0 ? when : dated;
    if (cut >= 0) {
      schedule = med.slice(cut).trim();
      med = med.slice(0, cut).trim();
    }
    let dose = '';
    const amount = med.match(
      /\s(\d+(?:\.\d+)?\s*(?:OD|BD|TDS|QID|HS|IU|mg|mcg|SC|IM|Daily|ml)|(?:1|2|3)\s*(?:OD|BD|TDS|QID|HS)|1BD|2BD|1OD|2OD|1TDS|2TDS)(?:\s*\([^)]*\))?\s*$/i
    );
    if (amount?.index != null) {
      dose = amount[1].trim();
      med = med.slice(0, amount.index).trim();
    } else {
      const fallback = med.match(/\b(\d+\s*(?:OD|BD|TDS|QID|Daily)|1BD|2BD|1OD|2OD)\b/i);
      if (fallback?.index != null) {
        dose = fallback[1].trim();
        med = (med.slice(0, fallback.index) + med.slice(fallback.index + fallback[0].length)).trim();
      }
    }
    return { med: med || item, dose: dose || '-', schedule: schedule || '-' };
  });
}

function formatEtCeller(cellerRaw: string, gradeRaw: string): string {
  const c = cellerRaw.trim();
  if (!c || c === '0' || c === '-') return '-';
  if (/celler|multi/i.test(c)) return c;
  const gNum = Number(gradeRaw.trim());
  const cNum = Number(c);
  const rawCodes = (Number.isInteger(gNum) && gNum >= 1 && gNum <= 4) || cNum === 1;
  if (!Number.isNaN(cNum) && Number.isInteger(cNum)) {
    if (rawCodes) {
      if (cNum >= 1 && cNum <= 9) return `${cNum + 1} Celler`;
      if (cNum === 10) return 'Multi Celler';
    } else if (cNum >= 2 && cNum <= 10) {
      return `${cNum} Celler`;
    }
  }
  return c;
}

function formatEtGrade(gradeRaw: string): string {
  const g = gradeRaw.trim();
  if (!g || g === '0' || g === '-') return '-';
  if (/i|grade/i.test(g)) return g;
  switch (g) {
    case '1':
      return 'I';
    case '2':
      return 'II';
    case '3':
      return 'III';
    case '4':
      return 'IV';
    default:
      return g;
  }
}

function formatBtExpansion(value: string): string {
  const v = value.trim();
  return !v || v === '0' ? '-' : v;
}

function formatBtGrade(gradeRaw: string): string {
  const g = gradeRaw.trim();
  if (!g || g === '0' || g === '-') return '-';
  if (g === '1') return 'A';
  if (g === '2') return 'B';
  if (g === '3') return 'C';
  return g;
}

function StrawCell({ raw }: { raw: string }) {
  const text = raw.trim();
  if (!text || text === '-') return <>-</>;
  let code = text;
  const at = code.toUpperCase().lastIndexOf('ST-');
  if (at >= 0) code = code.slice(at + 3);
  code = code.trim().toUpperCase();
  if (code.length > 2) code = code.slice(0, 2);
  const info = STRAW_COLOURS[code];
  if (!info) return <>{text}</>;
  return (
    <>
      <span className="cs-swatch" style={{ background: info.color }} />
      {`${code} - ${info.name}`}
    </>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="iui-meta-item">
      <span className="iui-meta-label">{label} :</span>
      <span className="iui-meta-val">{show(value)}</span>
    </div>
  );
}

function Kv({ label, value }: { label: string; value: string }) {
  return (
    <div className="iui-kv-row">
      <span className="iui-kv-label">{label} :</span>
      <span className="iui-kv-val">{show(value)}</span>
    </div>
  );
}

function Card({
  title,
  aside,
  children,
  flush,
}: {
  title: string;
  aside?: string;
  children: ReactNode;
  flush?: boolean;
}) {
  return (
    <div className="iui-card">
      <div className="iui-card-pill">
        <span className="iui-card-pill-left">{title}</span>
        {aside ? <span className="iui-card-pill-right">{aside}</span> : null}
      </div>
      <div className="iui-card-body" style={flush ? { padding: 0 } : undefined}>
        {children}
      </div>
    </div>
  );
}

function Title({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="iui-title-wrap">
      <div className="iui-title-pill">
        <div className="iui-title-text">{title}</div>
      </div>
      {subtitle ? <div className="iui-subtitle-text">{subtitle}</div> : null}
    </div>
  );
}

function themeFor(procedure: string): string {
  const text = procedure.toUpperCase();
  if (text.includes('THO') || text.includes('THAW OOCYTE')) return 'theme-tho';
  if (text.includes('FET') || text.includes('FROZEN EMBRYO')) return 'theme-fet';
  if (text.includes('OOCYTE FREEZ') || text.includes('FROZEN OOCYTE')) return 'theme-fzo';
  if (text.includes('ER') || text.includes('EMBRYO RECIPIENT')) return 'theme-er';
  if (text.includes('OR') || text.includes('OOCYTE RECIPIENT')) return 'theme-or';
  if (text.includes('OD') || text.includes('OOCYTE DONOR')) return 'theme-od';
  return 'theme-op';
}

function FrozenRows({ rows, blast }: { rows: ReportRow[]; blast?: boolean }) {
  return (
    <table className="iui-table">
      <thead>
        <tr>
          <th style={{ width: 35 }}>No.</th>
          <th>Source</th>
          {blast ? (
            <>
              <th>Exp</th>
              <th>ICM</th>
              <th>TE</th>
            </>
          ) : (
            <>
              <th>Celler</th>
              <th>Grade</th>
            </>
          )}
          <th>Straw</th>
          <th style={{ textAlign: 'left' }}>Remarks</th>
        </tr>
      </thead>
      <tbody>
        {rows.length === 0 ? (
          <tr>
            <td colSpan={blast ? 7 : 6}>-</td>
          </tr>
        ) : (
          rows.map((row, index) => {
            const cellerRaw = val(row, 'celler', 'Exp', 'CellStage');
            const gradeRaw = val(row, 'Grade', 'ICM', 'Icm');
            return (
              <tr key={index}>
                <td>{index + 1}</td>
                <td>{show(val(row, 'ETEDSource', 'Source'))}</td>
                {blast ? (
                  <>
                    <td>{formatBtExpansion(cellerRaw)}</td>
                    <td>{formatBtGrade(gradeRaw)}</td>
                    <td>{formatBtGrade(val(row, 'TE'))}</td>
                  </>
                ) : (
                  <>
                    <td>{formatEtCeller(cellerRaw, gradeRaw)}</td>
                    <td>{formatEtGrade(gradeRaw)}</td>
                  </>
                )}
                <td>
                  <StrawCell raw={val(row, 'Straw', 'Location', 'Loc')} />
                </td>
                <td className="col-remark">{show(val(row, 'Remark', 'Remarks'))}</td>
              </tr>
            );
          })
        )}
      </tbody>
    </table>
  );
}

function refrozenToRows(locations: ReportRow[], kind: 'Embryo' | 'Blastocyst'): ReportRow[] {
  return locations
    .filter((r) => val(r, 'Type').toLowerCase() === kind.toLowerCase())
    .map((r) => ({
      Source: val(r, 'Source'),
      celler: val(r, 'celler'),
      Grade: val(r, 'Grade'),
      TE: val(r, 'TE'),
      Straw: val(r, 'Location'),
      Remark: val(r, 'Remark'),
    }));
}

function EmbryoFreezeBlock({
  patient,
  etFrozen,
  btFrozen,
  refrozenLocations = [],
}: {
  patient: ReportRow | undefined;
  etFrozen: ReportRow[];
  btFrozen: ReportRow[];
  refrozenLocations?: ReportRow[];
}) {
  const etList = etFrozen.length > 0 ? etFrozen : refrozenToRows(refrozenLocations, 'Embryo');
  const btList = btFrozen.length > 0 ? btFrozen : refrozenToRows(refrozenLocations, 'Blastocyst');
  const when = formatSmartDateTime(patient, 'MaxDate', 'CycODate');
  const cycle = val(patient, 'CycID');
  return (
    <>
      <Card
        title="Embryo Frozen"
        aside={`Embryo Frozen: ${etList.length} | Cycle: ${show(cycle)} | Date: ${show(when)}`}
        flush
      >
        <FrozenRows rows={etList} />
      </Card>
      <Card
        title="Blastocyst Frozen"
        aside={`Blastocyst Frozen: ${btList.length} | Cycle: ${show(cycle)} | Date: ${show(when)}`}
        flush
      >
        <FrozenRows rows={btList} blast />
      </Card>
    </>
  );
}

function countOocyteFreezeItems(straws: ReportRow[], locations: ReportRow[]): number {
  if (straws.length > 0) return straws.length;
  return locations.reduce((acc, row) => {
    const n = Number(val(row, 'StageCount'));
    return acc + (!Number.isNaN(n) && n > 0 ? n : 1);
  }, 0);
}

function OocyteFreezeBlock({
  rows,
  patient,
  gamete = [],
  locations = [],
}: {
  rows: ReportRow[];
  patient: ReportRow | undefined;
  gamete?: ReportRow[];
  locations?: ReportRow[];
}) {
  const when = formatSmartDateTime(patient, 'MaxDate', 'CycODate', 'OPUDoneOn');
  const cycle = val(patient, 'CycID');
  const caption = val(patient, 'FreezeCaption');
  const locCount = countOocyteFreezeItems(rows, locations);

  const fallbackMii = Number(val(patient, 'SelfMII', 'FrzMII')) || 0;
  const fallbackMi = Number(val(patient, 'SelfMI', 'FrzMI')) || 0;
  const fallbackGv = Number(val(patient, 'SelfGV', 'FrzGV')) || 0;
  const gameteRows: Array<{ label: string; value: string }> =
    gamete.length > 0
      ? gamete.map((item) => ({
          label: val(item, 'Stage'),
          value: showNum(val(item, 'TotalCount', 'SelfCount')),
        }))
      : [
          { label: 'Oocytes Thawed / Frozen', value: showNum(val(patient, 'SelfTotal', 'FrzTotal', 'GameteA') || String(fallbackMii + fallbackMi + fallbackGv)) },
          { label: 'Metaphase II', value: showNum(String(fallbackMii)) },
          { label: 'Metaphase I', value: showNum(String(fallbackMi)) },
          { label: 'Germinal Vesicle', value: showNum(String(fallbackGv)) },
        ];

  const colsPerBand = 8;
  const strawBands: ReportRow[][] = [];
  for (let i = 0; i < rows.length; i += colsPerBand) {
    strawBands.push(rows.slice(i, i + colsPerBand));
  }
  const locationBands: ReportRow[][] = [];
  if (rows.length === 0 && locations.length > 0) {
    for (let i = 0; i < locations.length; i += colsPerBand) {
      locationBands.push(locations.slice(i, i + colsPerBand));
    }
  }

  const rightPill = `${caption ? `${caption} | ` : ''}Locations: ${locCount} | Cycle: ${show(cycle)} | Date: ${show(when)}`;

  return (
    <>
      <Card title="Gamete Distribution" flush>
        <table className="iui-table">
          <thead>
            <tr>
              <th style={{ textAlign: 'left' }}>Parameter</th>
              <th>Total Numbers</th>
            </tr>
          </thead>
          <tbody>
            {gameteRows.map((item, idx) => {
              const isSub = item.label.startsWith('    ') || item.label.startsWith('\t');
              return (
                <tr key={`${item.label}-${idx}`}>
                  <td
                    style={{
                      textAlign: 'left',
                      paddingLeft: isSub ? 22 : undefined,
                      fontWeight: isSub ? 500 : 700,
                      color: isSub ? '#475569' : undefined,
                    }}
                  >
                    {item.label.trim()}
                  </td>
                  <td style={{ fontWeight: isSub ? 400 : 700, color: isSub ? '#475569' : undefined }}>
                    {item.value}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
      <Card title="Oocyte Freezing Details" aside={rightPill} flush>
        {strawBands.length > 0 ? (
          <div className="oocyte-straw-horizontal">
            {strawBands.map((band, bIdx) => (
              <table key={bIdx} className="iui-table oocyte-straw-matrix">
                <thead>
                  <tr>
                    <th className="oocyte-straw-corner">Straw</th>
                    {band.map((s, idx) => (
                      <th key={idx}>
                        <StrawCell raw={val(s, 'straw', 'Straw', 'Location')} />
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="oocyte-straw-corner" style={{ textAlign: 'left', fontWeight: 700 }}>MII</td>
                    {band.map((s, idx) => (
                      <td key={idx}>{showNum(val(s, 'MII'))}</td>
                    ))}
                  </tr>
                  <tr>
                    <td className="oocyte-straw-corner" style={{ textAlign: 'left', fontWeight: 700 }}>MI</td>
                    {band.map((s, idx) => (
                      <td key={idx}>{showNum(val(s, 'MI'))}</td>
                    ))}
                  </tr>
                  <tr>
                    <td className="oocyte-straw-corner" style={{ textAlign: 'left', fontWeight: 700 }}>GV</td>
                    {band.map((s, idx) => (
                      <td key={idx}>{showNum(val(s, 'GV'))}</td>
                    ))}
                  </tr>
                  <tr>
                    <td className="oocyte-straw-corner" style={{ textAlign: 'left', fontWeight: 800 }}>Total</td>
                    {band.map((s, idx) => {
                      const total = (Number(val(s, 'MII')) || 0) + (Number(val(s, 'MI')) || 0) + (Number(val(s, 'GV')) || 0);
                      return <td key={idx}>{total}</td>;
                    })}
                  </tr>
                </tbody>
              </table>
            ))}
          </div>
        ) : locationBands.length > 0 ? (
          <div className="oocyte-straw-horizontal">
            {locationBands.map((band, bIdx) => (
              <table key={bIdx} className="iui-table oocyte-straw-matrix">
                <thead>
                  <tr>
                    <th className="oocyte-straw-corner">Location</th>
                    {band.map((loc, idx) => (
                      <th key={idx}>
                        <StrawCell raw={val(loc, 'Location')} />
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="oocyte-straw-corner" style={{ textAlign: 'left', fontWeight: 700 }}>Source</td>
                    {band.map((loc, idx) => (
                      <td key={idx}>{show(val(loc, 'Source'))}</td>
                    ))}
                  </tr>
                  <tr>
                    <td className="oocyte-straw-corner" style={{ textAlign: 'left', fontWeight: 700 }}>Count</td>
                    {band.map((loc, idx) => (
                      <td key={idx}>{showNum(val(loc, 'StageCount'))}</td>
                    ))}
                  </tr>
                </tbody>
              </table>
            ))}
          </div>
        ) : (
          <table className="iui-table">
            <tbody>
              <tr>
                <td>-</td>
              </tr>
            </tbody>
          </table>
        )}
      </Card>
    </>
  );
}

function TransferRows({ rows, blast }: { rows: ReportRow[]; blast?: boolean }) {
  return (
    <table className="iui-table">
      <thead>
        <tr>
          <th style={{ width: 35 }}>No.</th>
          <th>Source</th>
          {blast ? (
            <>
              <th>Exp</th>
              <th>ICM</th>
              <th>TE</th>
            </>
          ) : (
            <>
              <th>Celler</th>
              <th>Grade</th>
            </>
          )}
          <th style={{ textAlign: 'left' }}>Remarks</th>
        </tr>
      </thead>
      <tbody>
        {rows.length === 0 ? (
          <tr>
            <td colSpan={blast ? 6 : 5}>-</td>
          </tr>
        ) : (
          rows.map((row, index) => {
            const cellerRaw = val(row, 'celler', 'Exp', 'CellStage');
            const gradeRaw = val(row, 'Grade', 'ICM', 'Icm');
            return (
              <tr key={index}>
                <td>{index + 1}</td>
                <td>{show(val(row, 'ETEDSource', 'Source'))}</td>
                {blast ? (
                  <>
                    <td>{formatBtExpansion(cellerRaw)}</td>
                    <td>{formatBtGrade(gradeRaw)}</td>
                    <td>{formatBtGrade(val(row, 'TE'))}</td>
                  </>
                ) : (
                  <>
                    <td>{formatEtCeller(cellerRaw, gradeRaw)}</td>
                    <td>{formatEtGrade(gradeRaw)}</td>
                  </>
                )}
                <td className="col-remark">{show(val(row, 'Remark', 'Remarks'))}</td>
              </tr>
            );
          })
        )}
      </tbody>
    </table>
  );
}

function sumPair(ivf: string, icsi: string): string {
  const aRaw = (ivf || '').trim();
  const bRaw = (icsi || '').trim();
  const hasA = aRaw !== '' && !Number.isNaN(Number(aRaw));
  const hasB = bRaw !== '' && !Number.isNaN(Number(bRaw));
  if (!hasA && !hasB) return '-';
  return showNum(String((hasA ? Number(aRaw) : 0) + (hasB ? Number(bRaw) : 0)));
}

function HormoneTable({ row, hasOpu }: { row: ReportRow | undefined; hasOpu: boolean }) {
  const convDateCol = fieldDate(row, 'ConversionDate') ? 'ConversionDate' : 'Greendate';
  const convE2Col = fieldDate(row, 'ConversionDate') ? 'ConversionE2' : 'GreenE2';
  const convProgCol = fieldDate(row, 'ConversionDate') ? 'ConversionProg' : 'GreenProlactin';
  const opuDateCol = fieldDate(row, 'OPUDate') ? 'OPUDate' : 'OPUDoneOn';

  const bands: Array<[string, string, string, string, string, string]> = [
    ['pinkdate', 'pinkE2', 'pinkLH', '', '', ''],
    ['yellodate', 'yellowE2', '', 'yellowProlactin', '', ''],
    ...(hasOpu
      ? ([
          ['Greendate', 'GreenE2', '', '', 'GreenProlactin', 'Trigger / HCG'],
          [opuDateCol, 'OPUE2', '', '', 'OPUProg', 'OPU Day'],
        ] as Array<[string, string, string, string, string, string]>)
      : ([
          [convDateCol, convE2Col, '', '', convProgCol, 'Conversion Day'],
        ] as Array<[string, string, string, string, string, string]>)),
    ['ETDate', '', '', '', 'ETProg', 'Day of ET'],
    ['BTDate', '', '', '', 'BTProg', 'Day of BT'],
  ];
  const present = bands.filter(([date]) => fieldDate(row, date));
  return (
    <table className="iui-table">
      <thead>
        <tr>
          <th>Date</th>
          <th>E2 (pg/ml)</th>
          <th>LH (IU/ml)</th>
          <th>PRL (ng/ml)</th>
          <th>Prog / P4 (ng/ml)</th>
        </tr>
      </thead>
      <tbody>
        {present.length === 0 ? (
          <tr>
            <td colSpan={5}>-</td>
          </tr>
        ) : (
          present.map(([date, e2, lh, prl, prog, dayLabel], idx) => (
            <tr key={`${date}-${idx}`}>
              <td>
                {fieldDate(row, date)}
                {dayLabel ? (
                  <>
                    <br />
                    <span style={{ fontSize: 8.5, color: '#64748b', fontWeight: 600 }}>{dayLabel}</span>
                  </>
                ) : null}
              </td>
              <td>{showNum(val(row, e2))}</td>
              <td>{showNum(val(row, lh))}</td>
              <td>{showNum(val(row, prl))}</td>
              <td>{showNum(val(row, prog))}</td>
            </tr>
          ))
        )}
      </tbody>
    </table>
  );
}

function GameteTable({ row, allotted }: { row: ReportRow | undefined; allotted?: boolean }) {
  const rivf = val(row, 'RIVF');
  const ricsi = val(row, 'RICSI');
  const aspTotal =
    val(row, 'AspTotal', 'TotalEggCount') ||
    String((Number(rivf) || 0) + (Number(ricsi) || 0) || val(row, 'GameteA') || '0');
  const freshAllot = val(row, 'FreshAllotted', 'FreshTotal');
  const oocFrozen = val(row, 'OocytesFrozen', 'FrzTotal');
  const showOocSplit = !allotted && ((Number(freshAllot) || 0) > 0 || (Number(oocFrozen) || 0) > 0);

  const pairs: Array<[string, string, string]> = [
    ['Metaphase II', 'IVFMPhaseII', 'ICSIMPhaseII'],
    ['Oocytes Fertilised', 'IVF2PN', 'ICSI2PN'],
    ['Embryos Cleaved', 'IVFICleaved', 'ICSICleaved'],
    ['Embryos Transferred', 'IVFTransfer', 'ICSTransfer'],
    ['Embryos Frozen', 'IVFFroze', 'ICSFroze'],
    ['Blastocyst Transferred', 'BTIVFTransfer', 'BTICSTransfer'],
    ['Blastocyst Frozen', 'BTIVFFroze', 'BTICSFroze'],
  ];
  return (
    <table className="iui-table">
      <thead>
        <tr>
          <th style={{ textAlign: 'left' }}>Parameter</th>
          <th>Total</th>
          <th>IVF</th>
          <th>ICSI</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td style={{ textAlign: 'left', fontWeight: 700 }}>
            {allotted ? 'Total Oocytes Allotted' : 'Total Oocytes Aspirated'}
          </td>
          <td style={{ fontWeight: 700 }}>{showNum(aspTotal)}</td>
          <td>{allotted ? showNum(rivf) : '-'}</td>
          <td>{allotted ? showNum(ricsi) : '-'}</td>
        </tr>
        {showOocSplit ? (
          <>
            <tr>
              <td style={{ textAlign: 'left', paddingLeft: 18, fontWeight: 600, color: '#334155' }}>
                Fresh Oocytes Allotted
              </td>
              <td style={{ fontWeight: 600 }}>{showNum(freshAllot)}</td>
              <td>-</td>
              <td>-</td>
            </tr>
            <tr>
              <td style={{ textAlign: 'left', paddingLeft: 18, fontWeight: 600, color: '#334155' }}>
                Total Oocytes Frozen
              </td>
              <td style={{ fontWeight: 600 }}>{showNum(oocFrozen)}</td>
              <td>-</td>
              <td>-</td>
            </tr>
          </>
        ) : null}
        {pairs.map(([label, ivf, icsi]) => {
          const iv = val(row, ivf);
          const ic = val(row, icsi);
          return (
            <tr key={label}>
              <td style={{ textAlign: 'left', fontWeight: 700 }}>{label}</td>
              <td style={{ fontWeight: 700 }}>{sumPair(iv, ic)}</td>
              <td>{showNum(iv)}</td>
              <td>{showNum(ic)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function StageTable({ rows }: { rows: ReportRow[] }) {
  return (
    <table className="iui-table">
      <thead>
        <tr>
          <th style={{ textAlign: 'left' }}>Parameter</th>
          <th>Total</th>
          <th>IVF</th>
          <th>ICSI</th>
        </tr>
      </thead>
      <tbody>
        {rows.length === 0 ? (
          <tr>
            <td colSpan={4}>-</td>
          </tr>
        ) : (
          rows.map((row, index) => {
            const iv = val(row, 'IVF');
            const ic = val(row, 'ICSI');
            return (
              <tr key={`${val(row, 'Stage')}-${index}`}>
                <td style={{ textAlign: 'left', fontWeight: 700 }}>{show(val(row, 'Stage'))}</td>
                <td style={{ fontWeight: 700 }}>{sumPair(iv, ic)}</td>
                <td>{showNum(iv)}</td>
                <td>{showNum(ic)}</td>
              </tr>
            );
          })
        )}
      </tbody>
    </table>
  );
}

function ThawOutcomeTable({ row }: { row: ReportRow | undefined }) {
  const topLines: Array<[string, string, string, string, string]> = [
    ['Oocytes Thawed', 'ThawTotal', 'ThawMII', 'ThawMI', 'ThawGV'],
    ['Total Oocytes Survived', 'SurvTotal', 'SurvMII', 'SurvMI', 'SurvGV'],
  ];
  const icsiLines: Array<[string, string, string, string]> = [
    ['Oocytes Allotted', 'AllotMII', 'AllotMI', 'AllotGV'],
    ['Embryos Cleaved', 'CleaveMII', 'CleaveMI', 'CleaveGV'],
    ['Embryos Transferred', 'TransMII', 'TransMI', 'TransGV'],
    ['Embryos Frozen', 'FreezeMII', 'FreezeMI', 'FreezeGV'],
    ['Blastocyst Generated', 'BlastGenMII', 'BlastGenMI', 'BlastGenGV'],
    ['Blastocyst Frozen', 'BlastFrzMII', 'BlastFrzMI', 'BlastFrzGV'],
  ];
  const cell = (col: string) => {
    const raw = val(row, col);
    return raw ? showNum(raw) : '';
  };
  return (
    <table className="iui-table">
      <thead>
        <tr>
          <th style={{ textAlign: 'left' }}>Parameter</th>
          <th>Total</th>
          <th>MII</th>
          <th>MI</th>
          <th>GV</th>
        </tr>
      </thead>
      <tbody>
        {topLines.map(([label, total, mii, mi, gv]) => (
          <tr key={label}>
            <td style={{ textAlign: 'left', fontWeight: 700 }}>{label}</td>
            <td>{cell(total)}</td>
            <td>{cell(mii)}</td>
            <td>{cell(mi)}</td>
            <td>{cell(gv)}</td>
          </tr>
        ))}
        <tr style={{ background: '#f8fafc', fontWeight: 700 }}>
          <td style={{ textAlign: 'left' }} />
          <td style={{ textAlign: 'center', color: '#0f766e' }}>ICSI</td>
          <td />
          <td />
          <td />
        </tr>
        {icsiLines.map(([label, mii, mi, gv]) => (
          <tr key={label}>
            <td style={{ textAlign: 'left', fontWeight: 700 }}>{label}</td>
            <td />
            <td>{cell(mii)}</td>
            <td>{cell(mi)}</td>
            <td>{cell(gv)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function DonorSemenTable({ row }: { row: ReportRow }) {
  const r1Headers = ['Freezing ID', 'ID', 'Vol', 'Sperms', 'Motility', 'Prog. Motility', 'G1', 'G2', 'G3', 'G4'];
  const r1Vals = [
    val(row, 'FreezingId') || 'NA',
    val(row, 'DonorSrNo') || 'NA',
    val(row, 'Vol') || 'NA',
    val(row, 'Sperms') || 'NA',
    val(row, 'Motility') || 'NA',
    val(row, 'ProgMotility') || 'NA',
    val(row, 'G1') || 'NA',
    val(row, 'G2') || 'NA',
    val(row, 'G3') || 'NA',
    val(row, 'G4') || 'NA',
  ];
  const r2Headers = ['WBC', 'RBC', 'Epith Cell', 'Round Cell', 'Location', 'Frozen Date', 'Thaw Date', 'Thaw ID'];
  const r2Vals = [
    val(row, 'WBC') || 'NA',
    val(row, 'RBC') || 'NA',
    val(row, 'EpithCell') || 'NA',
    val(row, 'RoundCell') || 'NA',
    val(row, 'Location') || 'NA',
    formatDonorDate(val(row, 'FrozenDate')),
    formatDonorDate(val(row, 'ThawDate')),
    val(row, 'ThawId') || 'NA',
  ];
  return (
    <table className="iui-table cycle-semen-details-table">
      <tbody>
        <tr className="cycle-semen-details-header">
          {r1Headers.map((h) => (
            <td key={h} style={{ width: '10%' }}>{h}</td>
          ))}
        </tr>
        <tr className="cycle-semen-details-values">
          {r1Vals.map((v, idx) => (
            <td key={idx}>{v}</td>
          ))}
        </tr>
        <tr className="cycle-semen-details-header">
          {r2Headers.map((h) => (
            <td key={h} style={{ width: '10%' }}>{h}</td>
          ))}
          <td colSpan={2} style={{ minWidth: 120 }}>Aadhar Card No</td>
        </tr>
        <tr className="cycle-semen-details-values">
          {r2Vals.map((v, idx) => (
            <td key={idx}>{v}</td>
          ))}
          <td colSpan={2} style={{ whiteSpace: 'nowrap', letterSpacing: '0.03em', minWidth: 120 }}>
            {val(row, 'Aadhar') || 'NA'}
          </td>
        </tr>
      </tbody>
    </table>
  );
}

function MedTable({ raw }: { raw: string }) {
  const rows = medRows(raw);
  return (
    <table className="iui-table iui-med-table">
      <thead>
        <tr>
          <th style={{ width: 28 }}>Sr.</th>
          <th style={{ width: '38%', textAlign: 'left' }}>Medication / Injection</th>
          <th style={{ width: '15%' }}>Dose</th>
          <th style={{ width: '44%', textAlign: 'left' }}>Schedule</th>
        </tr>
      </thead>
      <tbody>
        {rows.length === 0 ? (
          <tr>
            <td colSpan={4}>-</td>
          </tr>
        ) : (
          rows.map((row, index) => (
            <tr key={index}>
              <td>{index + 1}</td>
              <td style={{ textAlign: 'left', fontWeight: 700 }}>{row.med}</td>
              <td>{row.dose}</td>
              <td style={{ textAlign: 'left' }}>{row.schedule}</td>
            </tr>
          ))
        )}
      </tbody>
    </table>
  );
}

export function SmartArtSheet({
  title,
  subtitle,
  procedure,
  cycleKind = 0,
  patient,
  patientName,
  partner,
  cycleId,
  etRows,
  btRows,
  etFrozen,
  btFrozen,
  refrozenLocations = [],
  oocyteSummary,
  oocyteStraw,
  oocyteGamete = [],
  oocyteLocations = [],
  gameteRows = [],
  erSemen = [],
  mode,
}: {
  title: string;
  subtitle?: string;
  procedure: string;
  cycleKind?: ArtCycleTypeIndex;
  patient: ReportRow | undefined;
  patientName: string;
  partner: string;
  cycleId: string;
  etRows: ReportRow[];
  btRows: ReportRow[];
  etFrozen: ReportRow[];
  btFrozen: ReportRow[];
  refrozenLocations?: ReportRow[];
  oocyteSummary?: ReportRow;
  oocyteStraw: ReportRow[];
  oocyteGamete?: ReportRow[];
  oocyteLocations?: ReportRow[];
  gameteRows?: ReportRow[];
  erSemen?: ReportRow[];
  mode: 'summary' | 'embryo' | 'oocyte';
}) {
  const isFet = cycleKind === 1;
  const isOocyte = cycleKind === 2;
  const isTho = cycleKind === 3;
  const isEr = cycleKind === 4;
  const isOr = cycleKind === 6;

  const activePatient = mode === 'oocyte' && oocyteSummary ? oocyteSummary : patient;
  const opu = formatSmartDateTime(activePatient, 'OPUDoneOn');
  const advice = linesOf(val(patient, 'CycOAdvice'));
  const postTreat = val(patient, 'CycOPostTreat');
  const hasOpu = !isFet && !isEr && !isOr && !isTho;
  const showOpu = hasOpu || (opu !== '-' && !isFet && !isEr);
  const leftTitle = isFet ? 'Embryo Thawing Outcome' : isTho ? 'Thawing Outcome' : 'Gamete Distribution';
  const embryoOrigin = val(patient, 'EmbryoOrigin', 'Origin');

  const fetEtCount =
    etRows.length > 0
      ? etRows.length
      : Number(val(gameteRows.find((r) => /Embryos Transferred/i.test(val(r, 'Stage'))), 'IVF')) +
          Number(val(gameteRows.find((r) => /Embryos Transferred/i.test(val(r, 'Stage'))), 'ICSI')) ||
        0;
  const fetBtCount =
    btRows.length > 0
      ? btRows.length
      : Number(val(gameteRows.find((r) => /Blastocyst Transferred/i.test(val(r, 'Stage'))), 'IVF')) +
          Number(val(gameteRows.find((r) => /Blastocyst Transferred/i.test(val(r, 'Stage'))), 'ICSI')) ||
        0;

  return (
    <div id="summary-sheet" className={`iui-report ${themeFor(procedure || subtitle || title)}`}>
      <Title
        title={title}
        subtitle={
          mode === 'summary'
            ? subtitle !== title
              ? subtitle
              : undefined
            : mode === 'embryo'
              ? 'Embryo Freezing Details'
              : val(activePatient, 'FreezeCaption') === 'Received from Donor'
                ? 'Frozen Oocyte Donor'
                : subtitle || 'Oocyte Freezing Details'
        }
      />
      <Card title="Patient & Cycle Details">
        <div className="iui-grid-3col">
          <div>
            <Field label="Name" value={val(activePatient, 'PatName') || patientName} />
            <Field label="Husband's Name" value={val(activePatient, 'patHusbName', 'PatHusbName', 'HusbName') || partner} />
            <Field label="Age" value={formatAge(val(activePatient, 'PatAge'))} />
          </div>
          <div>
            <Field label="Procedure" value={procedure} />
            <Field label="Cycle No." value={val(activePatient, 'CycID', 'CycIDOff') || cycleId} />
            <Field label="Smart Id" value={val(activePatient, 'PatID')} />
          </div>
          <div>
            <Field label="Date" value={formatSmartDateTime(activePatient, 'CycODate')} />
            <Field label="L.M.P." value={formatSmartDateTime(activePatient, 'CycHHLMP')} />
            {embryoOrigin ? <Field label="Embryo Origin" value={embryoOrigin} /> : null}
          </div>
        </div>
      </Card>

      {mode === 'summary' && (
        <>
          {isOocyte ? (
            <>
              <Card title="OPU Details">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: 10.5, fontWeight: 700, color: '#334155' }}>OPU Done On :</span>
                  <span className="iui-opu-when">{opu}</span>
                </div>
              </Card>
              <OocyteFreezeBlock rows={oocyteStraw} patient={activePatient} gamete={oocyteGamete} locations={oocyteLocations} />
            </>
          ) : (
            <>
              <div className="iui-grid-uo">
                <Card title="Follicular Phase Treatment & Stimulation Schedule" flush>
                  <MedTable raw={val(patient, 'TreatMent')} />
                </Card>
                <div>
                  {showOpu && (
                    <Card title="OPU Details">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontSize: 10.5, fontWeight: 700, color: '#334155' }}>OPU Done On :</span>
                        <span className="iui-opu-when">{opu}</span>
                      </div>
                    </Card>
                  )}
                  <Card title="Hormone Assays" flush>
                    <HormoneTable row={patient} hasOpu={hasOpu} />
                  </Card>
                  {isFet && (fetEtCount > 0 || fetBtCount > 0) && (
                    <Card title="Frozen Transfer Details" flush>
                      <table className="iui-table" style={{ width: '100%', borderCollapse: 'collapse', margin: 0 }}>
                        <thead>
                          <tr>
                            <th style={{ width: '50%', textAlign: 'center', padding: '5px 8px', fontWeight: 700 }}>FROZEN ET</th>
                            <th style={{ width: '50%', textAlign: 'center', padding: '5px 8px', fontWeight: 700 }}>FROZEN BT</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr>
                            <td style={{ textAlign: 'center', padding: 8, background: '#ffffff' }}>
                              <span style={{ display: 'inline-block', minWidth: 44, padding: '3px 12px', background: '#eff6ff', border: '1.5px solid #2563eb', borderRadius: 4, fontWeight: 800, fontSize: 13, color: '#1e3a8a' }}>
                                {fetEtCount}
                              </span>
                            </td>
                            <td style={{ textAlign: 'center', padding: 8, background: '#ffffff' }}>
                              <span style={{ display: 'inline-block', minWidth: 44, padding: '3px 12px', background: '#eff6ff', border: '1.5px solid #2563eb', borderRadius: 4, fontWeight: 800, fontSize: 13, color: '#1e3a8a' }}>
                                {fetBtCount}
                              </span>
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </Card>
                  )}
                </div>
              </div>

              <div className="iui-grid-uo">
                <Card title={leftTitle} flush>
                  {isFet || (isEr && gameteRows.length > 0) ? (
                    <StageTable rows={gameteRows} />
                  ) : isTho ? (
                    <ThawOutcomeTable row={patient} />
                  ) : (
                    <GameteTable row={patient} allotted={isOr} />
                  )}
                </Card>
                <div>
                  <Card
                    title="Embryo Transfer Details"
                    aside={`Transfer: ${formatSmartDateTime(patient, 'ETDate')} | Catheter: ${show(val(patient, 'ETCatheter'))}`}
                    flush
                  >
                    <TransferRows rows={etRows} />
                  </Card>
                  <Card
                    title="Blastocyst Transfer Details"
                    aside={`Transfer: ${formatSmartDateTime(patient, 'BTDate')} | Catheter: ${show(val(patient, 'BTCatheter'))}`}
                    flush
                  >
                    <TransferRows rows={btRows} blast />
                  </Card>
                </div>
              </div>

              {isEr && erSemen[0] ? (
                <Card title="Donor Sperm Details" flush>
                  <DonorSemenTable row={erSemen[0]} />
                </Card>
              ) : null}

              <div className="iui-grid-pair">
                <Card title="Post Transfer Advice">
                  <ol className="iui-bullet-list" style={{ paddingLeft: 14, listStyle: 'decimal' }}>
                    {(advice.length ? advice : ['-']).map((line, index) => (
                      <li key={index}>{line}</li>
                    ))}
                  </ol>
                </Card>
                <Card title="Post Transfer Treatment" flush>
                  <MedTable raw={postTreat} />
                </Card>
              </div>
            </>
          )}
        </>
      )}

      {mode === 'embryo' && (
        <>
          <Card title="OPU Details">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 10.5, fontWeight: 700, color: '#334155' }}>OPU Done On :</span>
              <span className="iui-opu-when">{opu}</span>
            </div>
          </Card>
          <EmbryoFreezeBlock patient={patient} etFrozen={etFrozen} btFrozen={btFrozen} refrozenLocations={refrozenLocations} />
        </>
      )}

      {mode === 'oocyte' && (
        <>
          <Card title="OPU Details">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 10.5, fontWeight: 700, color: '#334155' }}>OPU Done On :</span>
              <span className="iui-opu-when">{opu}</span>
            </div>
          </Card>
          <OocyteFreezeBlock rows={oocyteStraw} patient={activePatient} gamete={oocyteGamete} locations={oocyteLocations} />
        </>
      )}
    </div>
  );
}

export function SmartIuiSheet({
  title,
  subtitle,
  semenOnly,
  patientName,
  partner,
  uterus,
  analysis,
  follicular,
  suitableLabel,
  remarks,
}: {
  title: string;
  subtitle?: string;
  semenOnly: boolean;
  patientName: string;
  partner: string;
  uterus?: ReportRow;
  analysis?: ReportRow;
  follicular: ReportRow[];
  suitableLabel?: string;
  remarks?: string;
}) {
  const name = val(uterus, 'PatFullName', 'PatName') || patientName;
  return (
    <div id="summary-sheet" className="iui-report">
      <Title title={title} subtitle={subtitle} />
      <Card title={semenOnly ? 'Patient & Sample Details' : 'Patient & Cycle Details'}>
        <div className="iui-grid-3col">
          {semenOnly ? (
            <>
              <div>
                <Field label="Name" value={name} />
                <Field label="Lab Operator" value={val(analysis, 'LabOptName')} />
                <Field label="Contamination" value={val(analysis, 'IUIAContaminationName')} />
              </div>
              <div>
                <Field label="Sperm ID" value={val(analysis, 'SpermName')} />
                <Field label="Coll. Prob" value={val(analysis, 'CollProbName')} />
                <Field label="Method" value={val(analysis, 'MtdName')} />
              </div>
              <div>
                <Field label="Date" value={fieldDate(analysis, 'IUIADate')} />
                <Field label="Indication" value={val(analysis, 'IUIIndicationName') || val(uterus, 'IUIIndicationName')} />
                <Field label="Abstinence" value={val(analysis, 'IUIAAbstinence') ? `${val(analysis, 'IUIAAbstinence')} Days` : ''} />
              </div>
            </>
          ) : (
            <>
              <div>
                <Field label="Name" value={name} />
                <Field label="Husband" value={val(uterus, 'PatHusbName') || partner} />
                <Field label="Ref By" value={val(uterus, 'RefDoctor')} />
              </div>
              <div>
                <Field label="Date" value={fieldDate(analysis, 'IUIADate') || fieldDate(uterus, 'IUIUODateOfCreation')} />
                <Field label="L.M.P." value={fieldDate(uterus, 'IUISLMP')} />
              </div>
              <div>
                <Field label="Indication" value={val(analysis, 'IUIIndicationName') || val(uterus, 'IUIIndicationName')} />
                <Field label="Cycle No." value={val(uterus, 'IUIIDOff', 'IUIID')} />
              </div>
            </>
          )}
        </div>
      </Card>

      {!semenOnly && (
        <>
          <div className="iui-grid-uo">
            <Card title="Uterus">
              <ul className="iui-bullet-list">
                <li><b>Uterus :</b> {show(val(uterus, 'IUIUterusText'))}</li>
                <li><b>Measurement LxBxT :</b> {val(uterus, 'IUIUMeasurement') ? `${val(uterus, 'IUIUMeasurement')} Cms` : '- Cms'}</li>
                <li><b>Focal Lesion :</b> {show(val(uterus, 'IUIUFocalLesion'))}</li>
                <li><b>Echopattern :</b> {show(val(uterus, 'IUIUEchoText', 'IUIOEchoPattern'))}</li>
                <li><b>Endometrial Echo :</b> {show(val(uterus, 'IUIUEchoEndo'))}</li>
              </ul>
            </Card>
            <div>
              <Card title="Ovaries">
                <div className="iui-ovary-row">
                  <span><b>Size (Lt) :</b> {show(val(uterus, 'IUIOSizeLt'))}</span>
                  <span><b>Size (Rt) :</b> {show(val(uterus, 'IUIOSizeRt'))}</span>
                </div>
              </Card>
              <Card title="Associated Finding">
                <div className="iui-treatment-body">{show(val(uterus, 'IUIFAF'))}</div>
              </Card>
            </div>
          </div>
          <Card title="Follicular Study With Stimulation" flush>
            <table className="iui-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Day</th>
                  <th>(Lt) Ovary Follicle in mms</th>
                  <th>(Rt) Ovary Follicle in mms</th>
                  <th>Endo Thickness</th>
                  <th>CX Mucus</th>
                  <th>Remark</th>
                </tr>
              </thead>
              <tbody>
                {follicular.length === 0 ? (
                  <tr>
                    <td colSpan={7}>-</td>
                  </tr>
                ) : (
                  follicular.map((row, index) => (
                    <tr key={index}>
                      <td>{show(fieldDate(row, 'IUIFSDate'))}</td>
                      <td>{show(val(row, 'IUIFSDay'))}</td>
                      <td>{show(val(row, 'IUIFSLtRd', 'IUIFSLtOveryFollicle'))}</td>
                      <td>{show(val(row, 'IUIFSRtRd', 'IUIFSRtOveryFollicle'))}</td>
                      <td>{show(val(row, 'IUIFSEndoThickness'))}</td>
                      <td>{show(val(row, 'IUIFSCXMucus'))}</td>
                      <td className="col-remark">{show(val(row, 'IUIFSRemark'))}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </Card>
          <Card title="Semen Sample Details">
            <div className="iui-grid-3col">
              <div>
                <Field label="Name" value={name} />
                <Field label="Lab Operator" value={val(analysis, 'LabOptName')} />
                <Field label="Contamination" value={val(analysis, 'IUIAContaminationName')} />
              </div>
              <div>
                <Field label="Sperm ID" value={val(analysis, 'SpermName')} />
                <Field label="Coll. Prob" value={val(analysis, 'CollProbName')} />
                <Field label="Method" value={val(analysis, 'MtdName')} />
              </div>
              <div>
                <Field label="Date" value={fieldDate(analysis, 'IUIADate')} />
                <Field label="Media" value={val(analysis, 'IUIAMediaUsed')} />
                <Field label="Washes" value={val(analysis, 'IUIAWashes')} />
              </div>
            </div>
          </Card>
        </>
      )}

      <div className="iui-grid-process">
        <Card title="Before Processing">
          <div className="iui-subgrid-2">
            <div>
              <Kv label="Appearance" value={val(analysis, 'AppName')} />
              <Kv label="Color" value={val(analysis, 'ColName')} />
              <Kv label="Viscosity" value={val(analysis, 'ViscoName')} />
              <Kv label="Normomorphs" value={[val(analysis, 'IUIANMPH1'), val(analysis, 'IUIANMPH2')].filter(Boolean).join(' - ')} />
              <Kv label="Liquefaction" value={val(analysis, 'LiqName')} />
              <Kv label="Time of Liq." value={val(analysis, 'IUIATimeOfLiq')} />
              <Kv label="Agglutination" value={val(analysis, 'IUIAAgglut')} />
              <Kv label="pH" value={val(analysis, 'IUIApH')} />
            </div>
            <div>
              <Kv label="Vol." value={val(analysis, 'IUIABVol')} />
              <Kv label="Total Sperms" value={val(analysis, 'IUIABSperms')} />
              <Kv label="Total Motility" value={val(analysis, 'IUIABMotility')} />
              <Kv label="Prog. Motility" value={val(analysis, 'IUIABProgMotility')} />
              <Kv label="Grade I" value={val(analysis, 'IUIABGrade1')} />
              <Kv label="Grade II" value={val(analysis, 'IUIABGrade2')} />
              <Kv label="Grade III" value={val(analysis, 'IUIABGrade3')} />
              <Kv label="Grade IV" value={val(analysis, 'IUIABGrade4')} />
            </div>
          </div>
        </Card>
        <div>
          <Card title="After Processing">
            <Kv label="Vol." value={val(analysis, 'IUIAAVol')} />
            <Kv label="Conc. Total Sperms" value={val(analysis, 'IUIAASperms')} />
            <Kv label="Total Motility" value={val(analysis, 'IUIAAMotility')} />
            <Kv label="Prog Motility" value={val(analysis, 'IUIAAProgMotility')} />
            <Kv label="Linearity" value={val(analysis, 'LinAName', 'LinName')} />
            {suitableLabel ? <Kv label="Final Status" value={suitableLabel} /> : null}
          </Card>
          {semenOnly && (
            <Card title="Survival">
              <Kv label="12 Hours" value={val(analysis, 'IUIAAS12Hr')} />
              <Kv label="24 Hours" value={val(analysis, 'IUIAAS24Hr')} />
            </Card>
          )}
        </div>
      </div>

      {!semenOnly && val(uterus, 'IUIOPostTreat') && (
        <Card title="Post IUI Treatment">
          <div className="iui-treatment-body">{plain(val(uterus, 'IUIOPostTreat'))}</div>
        </Card>
      )}
      {(remarks || val(analysis, 'IUIARemarks') || val(uterus, 'IUIOAdvice')) && (
        <Card title="Impression">
          <div className="iui-treatment-body">
            {plain(remarks || val(analysis, 'IUIARemarks') || val(uterus, 'IUIOAdvice'))}
          </div>
        </Card>
      )}
    </div>
  );
}
