/**
 * Code 128-B encoder. Patterns are the ISO/IEC 15417 module widths.
 * Each symbol is six widths that sum to 11, except Stop which is 13.
 */

const PATTERNS = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
];

const START_B = 104;
const STOP = 106;
const QUIET = 10;

export interface Code128Bar {
  x: number;
  w: number;
  bar: boolean;
}

export function encodeCode128(raw: string): { total: number; bars: Code128Bar[] } | null {
  const value = String(raw || '').replace(/[^\x20-\x7E]/g, '').trim();
  if (!value) return null;

  const data = [...value].map((ch) => ch.charCodeAt(0) - 32);
  let checksum = START_B;
  data.forEach((code, index) => {
    checksum += code * (index + 1);
  });
  checksum %= 103;

  const symbols = [START_B, ...data, checksum, STOP];
  const bars: Code128Bar[] = [];
  let x = QUIET;

  for (const symbol of symbols) {
    const pattern = PATTERNS[symbol];
    if (!pattern) return null;
    for (let i = 0; i < pattern.length; i++) {
      const w = Number(pattern[i]);
      if (i % 2 === 0) bars.push({ x, w, bar: true });
      x += w;
    }
  }

  return { total: x + QUIET, bars };
}
