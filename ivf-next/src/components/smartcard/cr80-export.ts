import { PDFDocument, rgb } from 'pdf-lib';
import QRCode from 'qrcode';
import { encodeCode128 } from '@/lib/code128';
import { transliterateToHindi } from '@/lib/hindi-transliterate';
import type { Cr80CardData, Cr80Ribbon } from '@/components/smartcard/cr80-card-renderer';

const BILINGUAL_CANVAS_FONT =
  '"Outfit", "Noto Sans Devanagari", "Plus Jakarta Sans", "Nirmala UI", "Mangal", "Segoe UI", Arial, sans-serif';
const DISPLAY_CANVAS_FONT =
  '"Outfit", "Noto Sans Devanagari", "Plus Jakarta Sans", "Segoe UI", sans-serif';

export const CR80_WIDTH_MM = 85.6;
export const CR80_HEIGHT_MM = 53.98;
const MM_TO_PT = 72 / 25.4;
export const CR80_WIDTH_PT = CR80_WIDTH_MM * MM_TO_PT;
export const CR80_HEIGHT_PT = CR80_HEIGHT_MM * MM_TO_PT;

// Exact 300 DPI raster dimensions for 85.60mm x 53.98mm
export const CR80_WIDTH_PX = 1011;
export const CR80_HEIGHT_PX = 638;

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function drawOceanBackdrop(ctx: CanvasRenderingContext2D, W: number, H: number) {
  const baseGrad = ctx.createLinearGradient(0, H * 0.1, W, H * 0.9);
  baseGrad.addColorStop(0, '#05162d');
  baseGrad.addColorStop(0.52, '#092b4c');
  baseGrad.addColorStop(0.86, '#0d4d6b');
  baseGrad.addColorStop(1, '#12667a');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, W, H);

  const glow = ctx.createRadialGradient(W * 0.84, H * 0.48, 10, W * 0.84, H * 0.48, W * 0.46);
  glow.addColorStop(0, 'rgba(45, 212, 191, 0.14)');
  glow.addColorStop(0.6, 'rgba(56, 189, 248, 0.05)');
  glow.addColorStop(1, 'rgba(5, 22, 45, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  const waves = [
    { x0: 0.28, y0: 0.82, c1x: 0.5, c1y: 0.58, c2x: 0.68, c2y: 0.7, y1: 0.28, stroke: 'rgba(255,255,255,0.07)', w: 2.4 },
    { x0: 0.35, y0: 0.88, c1x: 0.55, c1y: 0.66, c2x: 0.73, c2y: 0.77, y1: 0.4, stroke: 'rgba(103,232,249,0.09)', w: 2 },
  ];
  for (const wv of waves) {
    ctx.beginPath();
    ctx.moveTo(W * wv.x0, H * wv.y0);
    ctx.bezierCurveTo(W * wv.c1x, H * wv.c1y, W * wv.c2x, H * wv.c2y, W + 20, H * wv.y1);
    ctx.strokeStyle = wv.stroke;
    ctx.lineWidth = wv.w;
    ctx.stroke();
  }

  const hg = ctx.createLinearGradient(W * 0.55, H * 0.1, W, H * 0.7);
  hg.addColorStop(0, 'rgba(103, 232, 249, 0.2)');
  hg.addColorStop(1, 'rgba(255, 255, 255, 0.04)');
  ctx.strokeStyle = hg;
  ctx.lineWidth = 3.2;

  ctx.beginPath();
  ctx.moveTo(W * 0.56, H * 0.54);
  ctx.bezierCurveTo(W * 0.63, H * 0.32, W * 0.73, H * 0.57, W * 0.82, H * 0.29);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(W * 0.56, H * 0.39);
  ctx.bezierCurveTo(W * 0.64, H * 0.61, W * 0.73, H * 0.32, W * 0.82, H * 0.55);
  ctx.stroke();
}

function drawNfcIcon(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, color: string) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 3.6;
  ctx.lineCap = 'round';
  const cx = x + size * 0.15;
  const cy = y + size * 0.5;
  [0.24, 0.42, 0.6, 0.78].forEach((rFrac, i) => {
    ctx.globalAlpha = i === 3 ? 0.8 : 1;
    ctx.beginPath();
    ctx.arc(cx, cy, size * rFrac, -0.58, 0.58);
    ctx.stroke();
  });
  ctx.restore();
}

function drawCode128OnCanvas(
  ctx: CanvasRenderingContext2D,
  value: string,
  x: number,
  y: number,
  w: number,
  h: number
) {
  const encoded = encodeCode128(value);
  if (!encoded) return;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#000000';
  const unitW = w / encoded.total;
  for (const bar of encoded.bars) {
    ctx.fillRect(x + bar.x * unitW, y, bar.w * unitW, h);
  }
}

async function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

export async function renderCr80CardToDataUrl(params: {
  card: Cr80CardData;
  qrValue: string;
  side: 'front' | 'back';
  ribbon?: Cr80Ribbon;
  clinicName?: string;
  footerText?: string;
}): Promise<string> {
  const {
    card,
    qrValue,
    side,
    ribbon = 'ymcko',
    clinicName = 'SMART',
    footerText = 'Clinic Contact: +91 22 4900 8800',
  } = params;
  const isMono = ribbon === 'resin-black';
  const brand = (clinicName || 'SMART').trim().toUpperCase();
  const contactDisplay = (card.contactNo || '').trim() || '+91 98204 51120';
  const addressDisplay =
    (card.address || '').trim() || 'Flat 402, Sunshine Residency, Bandra West, Mumbai - 400050';
  const resolvedFooter = footerText.trim() || 'Clinic Contact: +91 22 4900 8800';

  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed with fallback system Hindi/English fonts
    }
  }

  // Render at 600 DPI (2x oversampled 2022x1276) mapped cleanly onto 1011x638 coordinates
  // to guarantee razor-sharp Hindi Devanagari matras and English letterforms with zero blur.
  const EXPORT_SCALE = 2;
  const W = CR80_WIDTH_PX;
  const H = CR80_HEIGHT_PX;
  const canvas = document.createElement('canvas');
  canvas.width = W * EXPORT_SCALE;
  canvas.height = H * EXPORT_SCALE;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');
  ctx.scale(EXPORT_SCALE, EXPORT_SCALE);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  if (isMono) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);
  } else {
    drawOceanBackdrop(ctx, W, H);
  }

  /* ---------------------------------------------------------------------- */
  /* BACK SIDE AT EXACT 600 DPI (PATIENT ADDRESS + CLINIC CONTACT)          */
  /* ---------------------------------------------------------------------- */
  if (side === 'back') {
    const barcodeValue = card.identifierId;

    const drawBackWrapped = (text: string, x: number, startY: number, maxW: number, lineH: number) => {
      const words = text.split(/\s+/).filter(Boolean);
      let line = '';
      let y = startY;
      for (const word of words) {
        const test = line ? `${line} ${word}` : word;
        if (ctx.measureText(test).width > maxW && line) {
          ctx.fillText(line, x, y);
          line = word;
          y += lineH;
        } else {
          line = test;
        }
      }
      if (line) {
        ctx.fillText(line, x, y);
        y += lineH;
      }
      return y;
    };

    ctx.fillStyle = isMono ? '#475569' : 'rgba(207, 250, 254, 0.8)';
    ctx.font = `700 19px ${DISPLAY_CANVAS_FONT}`;
    ctx.fillText('PATIENT INFORMATION & CLINIC DIRECTORY', 42, 34);

    ctx.fillStyle = isMono ? '#020617' : '#12161f';
    ctx.fillRect(0, 46, W, 90);

    const bodyTop = 162;
    const midX = 505;

    ctx.strokeStyle = isMono ? '#cbd5e1' : 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(midX, bodyTop);
    ctx.lineTo(midX, H - 36);
    ctx.stroke();

    drawRoundedRect(ctx, 42, bodyTop, 425, 68, 8);
    ctx.fillStyle = '#f1f5f9';
    ctx.fill();
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = isMono ? '#334155' : '#cbd5e1';
    ctx.font = `600 19px ${BILINGUAL_CANVAS_FONT}`;
    ctx.fillText('Authorized Signature', 42, bodyTop + 92);

    ctx.fillStyle = isMono ? '#0f172a' : '#fde68a';
    ctx.font = `700 19px ${DISPLAY_CANVAS_FONT}`;
    ctx.fillText('PATIENT ADDRESS:', 42, 324);
    ctx.fillStyle = isMono ? '#1e293b' : '#ffffff';
    ctx.font = `600 20px ${BILINGUAL_CANVAS_FONT}`;
    const afterAddrY = drawBackWrapped(addressDisplay, 42, 354, 430, 28);

    ctx.fillStyle = isMono ? '#0f172a' : '#fde68a';
    ctx.font = `700 19px ${DISPLAY_CANVAS_FONT}`;
    ctx.fillText('CONTACT:', 42, Math.max(afterAddrY + 14, 456));
    ctx.fillStyle = isMono ? '#0f172a' : '#ffffff';
    ctx.font = `700 20px ${BILINGUAL_CANVAS_FONT}`;
    ctx.fillText(contactDisplay, 148, Math.max(afterAddrY + 14, 456));

    ctx.fillStyle = isMono ? '#0f172a' : '#fde68a';
    ctx.font = `700 19px ${DISPLAY_CANVAS_FONT}`;
    ctx.fillText('DOB:', 42, Math.max(afterAddrY + 48, 492));
    ctx.fillStyle = isMono ? '#334155' : '#e0f2fe';
    ctx.font = `600 20px ${BILINGUAL_CANVAS_FONT}`;
    ctx.fillText(
      `${card.dob || '14/05/1992'}${card.bloodGroup ? ` | ${card.bloodGroup}` : ''}`,
      98,
      Math.max(afterAddrY + 48, 492)
    );

    drawRoundedRect(ctx, 540, bodyTop, 429, 100, 10);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    drawCode128OnCanvas(ctx, barcodeValue, 558, bodyTop + 12, 393, 58);
    ctx.fillStyle = '#0f172a';
    ctx.font = '700 20px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`PatID: ${card.identifierId}`, 754, bodyTop + 90);
    ctx.textAlign = 'left';

    ctx.fillStyle = isMono ? '#0f172a' : '#ffffff';
    ctx.font = `800 28px ${DISPLAY_CANVAS_FONT}`;
    ctx.fillText(brand, 540, 326);
    ctx.fillStyle = isMono ? '#475569' : 'rgba(207, 250, 254, 0.88)';
    ctx.font = `600 20px ${BILINGUAL_CANVAS_FONT}`;
    ctx.fillText('Fertility Clinic & IVF Lab', 540, 356);

    ctx.fillStyle = isMono ? '#0f172a' : '#fde68a';
    ctx.font = `700 19px ${DISPLAY_CANVAS_FONT}`;
    ctx.fillText('CLINIC CONTACT NO:', 540, 412);
    ctx.fillStyle = isMono ? '#0f172a' : '#ffffff';
    ctx.font = `800 23px ${DISPLAY_CANVAS_FONT}`;
    ctx.fillText('+91 22 4900 8800', 540, 444);

    ctx.fillStyle = isMono ? '#334155' : '#e2e8f0';
    ctx.font = `500 18px ${BILINGUAL_CANVAS_FONT}`;
    ctx.fillText('Non-transferable patient identity card.', 540, 502);
    ctx.fillText('Return to clinic if found.', 540, 528);

    return canvas.toDataURL('image/png');
  }

  /* ---------------------------------------------------------------------- */
  /* FRONT SIDE AT EXACT 300 DPI                                            */
  /* ---------------------------------------------------------------------- */
  ctx.save();
  ctx.strokeStyle = isMono ? '#0f172a' : '#e0f2fe';
  ctx.lineWidth = 4.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(46, 76);
  ctx.bezierCurveTo(64, 72, 76, 46, 106, 42);
  ctx.moveTo(46, 42);
  ctx.bezierCurveTo(64, 46, 76, 72, 106, 76);
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = isMono ? '#0f172a' : '#ffffff';
  ctx.font = '900 30px Arial, Helvetica, sans-serif';
  ctx.fillText(`${brand} • FERTILITY CLINIC & IVF LAB`, 124, 56);

  drawRoundedRect(ctx, 124, 68, 284, 30, 15);
  const pillGrad = ctx.createLinearGradient(124, 68, 408, 98);
  pillGrad.addColorStop(0, isMono ? '#0f172a' : '#25a6ba');
  pillGrad.addColorStop(1, isMono ? '#0f172a' : '#2dd4bf');
  ctx.fillStyle = pillGrad;
  ctx.fill();

  ctx.fillStyle = isMono ? '#ffffff' : '#091d36';
  ctx.font = '800 18px Arial, Helvetica, sans-serif';
  ctx.fillText('PATIENT IDENTITY CARD', 142, 89);

  drawNfcIcon(ctx, 910, 42, 58, isMono ? '#0f172a' : '#ffffff');

  // Left: Patient Photo (uploaded image or portrait placeholder)
  const photoX = 44;
  const photoY = 186;
  const photoW = 188;
  const photoH = 224;
  drawRoundedRect(ctx, photoX, photoY, photoW, photoH, 20);
  ctx.fillStyle = isMono ? '#f1f5f9' : 'rgba(226, 232, 240, 0.9)';
  ctx.fill();
  ctx.strokeStyle = isMono ? '#0f172a' : 'rgba(255,255,255,0.6)';
  ctx.lineWidth = 3;
  ctx.stroke();

  if (card.photoUrl) {
    try {
      const pImg = await loadImage(card.photoUrl);
      ctx.save();
      drawRoundedRect(ctx, photoX, photoY, photoW, photoH, 20);
      ctx.clip();
      const scale = Math.max(photoW / pImg.width, photoH / pImg.height);
      const dw = pImg.width * scale;
      const dh = pImg.height * scale;
      ctx.drawImage(pImg, photoX + (photoW - dw) / 2, photoY + (photoH - dh) / 2, dw, dh);
      ctx.restore();
    } catch {
      ctx.fillStyle = '#7c8b9c';
      ctx.beginPath();
      ctx.arc(photoX + photoW / 2, photoY + 86, 32, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(photoX + photoW / 2, photoY + 178, 52, Math.PI, 0);
      ctx.fill();
    }
  } else {
    ctx.fillStyle = isMono ? '#334155' : '#7c8b9c';
    ctx.beginPath();
    ctx.arc(photoX + photoW / 2, photoY + 86, 32, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(photoX + photoW / 2, photoY + 178, 52, Math.PI, 0);
    ctx.fill();
  }

  // Center: Crisp Bilingual Hindi + English Patient Details (zero shadowBlur for sharp text)
  const textX = 252;
  const maxTextWidth = 516;
  const hindiName = (card.holderNameHindi || '').trim() || transliterateToHindi(card.holderName);
  const husbandHindi =
    (card.secondaryNameHindi || '').trim() ||
    (card.secondaryName ? transliterateToHindi(card.secondaryName) : '');

  const drawWrappedLine = (text: string, x: number, startY: number, maxW: number, lineH: number) => {
    const words = text.split(/\s+/).filter(Boolean);
    let line = '';
    let y = startY;
    for (const word of words) {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width > maxW && line) {
        ctx.fillText(line, x, y);
        line = word;
        y += lineH;
      } else {
        line = test;
      }
    }
    if (line) {
      ctx.fillText(line, x, y);
      y += lineH;
    }
    return y;
  };

  let curY = 200;
  if (hindiName) {
    ctx.fillStyle = isMono ? '#020617' : '#ffffff';
    ctx.font = `700 33px ${BILINGUAL_CANVAS_FONT}`;
    curY = drawWrappedLine(hindiName, textX, curY, maxTextWidth, 40);
  }

  ctx.fillStyle = isMono ? '#020617' : '#ffffff';
  ctx.font = `700 31px ${DISPLAY_CANVAS_FONT}`;
  curY = drawWrappedLine(card.holderName, textX, curY + 2, maxTextWidth, 36);

  // Stylish gold-to-teal accent divider under name
  const barGrad = ctx.createLinearGradient(textX, curY - 18, textX + 140, curY - 18);
  barGrad.addColorStop(0, isMono ? '#0f172a' : '#fcd34d');
  barGrad.addColorStop(0.55, isMono ? '#0f172a' : '#67e8f9');
  barGrad.addColorStop(1, isMono ? '#0f172a' : '#2dd4bf');
  ctx.fillStyle = barGrad;
  drawRoundedRect(ctx, textX, curY - 22, 140, 4, 2);
  ctx.fill();

  curY += 12;
  ctx.font = `700 20px ${DISPLAY_CANVAS_FONT}`;
  ctx.fillStyle = isMono ? '#334155' : '#fde68a';
  ctx.fillText('PATID:', textX, curY);
  ctx.fillStyle = isMono ? '#020617' : '#ffffff';
  ctx.font = `800 21px ${DISPLAY_CANVAS_FONT}`;
  ctx.fillText(card.identifierId, textX + 76, curY);
  curY += 31;

  if (card.secondaryName) {
    ctx.font = `700 20px ${BILINGUAL_CANVAS_FONT}`;
    ctx.fillStyle = isMono ? '#334155' : '#fde68a';
    const labelStr = 'पति / HUSBAND: ';
    const labelW = ctx.measureText(labelStr).width;
    ctx.fillText(labelStr, textX, curY);
    ctx.fillStyle = isMono ? '#020617' : '#ffffff';
    ctx.font = `700 21px ${BILINGUAL_CANVAS_FONT}`;
    const valStr = `${husbandHindi} • ${card.secondaryName}`;
    if (ctx.measureText(valStr).width <= maxTextWidth - labelW) {
      ctx.fillText(valStr, textX + labelW, curY);
      curY += 30;
    } else {
      curY = drawWrappedLine(valStr, textX, curY + 28, maxTextWidth, 28);
      curY += 2;
    }
  }

  ctx.font = `700 20px ${DISPLAY_CANVAS_FONT}`;
  ctx.fillStyle = isMono ? '#334155' : '#fde68a';
  ctx.fillText('DOB:', textX, curY);
  ctx.fillStyle = isMono ? '#020617' : '#ffffff';
  ctx.font = `600 21px ${BILINGUAL_CANVAS_FONT}`;
  ctx.fillText(card.dob || '14/05/1992', textX + 60, curY);
  curY += 30;

  ctx.font = `700 20px ${DISPLAY_CANVAS_FONT}`;
  ctx.fillStyle = isMono ? '#334155' : '#fde68a';
  ctx.fillText('CONTACT:', textX, curY);
  ctx.fillStyle = isMono ? '#020617' : '#ffffff';
  ctx.font = `700 21px ${BILINGUAL_CANVAS_FONT}`;
  ctx.fillText(contactDisplay, textX + 108, curY);

  // Right: Clean Witness QR Code (no RFID text below QR)
  const qrDataUrl = await QRCode.toDataURL(qrValue, {
    width: 480,
    margin: 1,
    color: { dark: '#000000', light: '#ffffff' },
    errorCorrectionLevel: 'M',
  });
  const qrImg = await loadImage(qrDataUrl);

  const qrSizePx = 176;
  const qrBoxX = W - 42 - qrSizePx;
  const qrBoxY = 205;

  drawRoundedRect(ctx, qrBoxX, qrBoxY, qrSizePx, qrSizePx, 14);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  if (isMono) {
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  const padPx = 11;
  ctx.drawImage(qrImg, qrBoxX + padPx, qrBoxY + padPx, qrSizePx - padPx * 2, qrSizePx - padPx * 2);

  // Bottom Footer Details Bar: Brand + Clinic Contact No (no website URL)
  const footerRuleY = H - 56;
  ctx.strokeStyle = isMono ? '#cbd5e1' : 'rgba(165, 243, 252, 0.28)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(42, footerRuleY);
  ctx.lineTo(W - 42, footerRuleY);
  ctx.stroke();

  ctx.fillStyle = isMono ? '#334155' : '#cffafe';
  ctx.font = `700 17px ${DISPLAY_CANVAS_FONT}`;
  ctx.fillText(`${brand} IVF • LIFETIME PATIENT CARD`, 42, H - 27);

  ctx.textAlign = 'right';
  ctx.fillStyle = isMono ? '#0f172a' : '#fde68a';
  ctx.font = `700 18px ${DISPLAY_CANVAS_FONT}`;
  ctx.fillText(resolvedFooter, W - 42, H - 27);
  ctx.textAlign = 'left';

  return canvas.toDataURL('image/png');
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export async function downloadCr80Pdf(params: {
  card: Cr80CardData;
  qrValue: string;
  ribbon: Cr80Ribbon;
  sides: 'both' | 'front' | 'back';
  preset: 'zc300' | 'zd611r' | 'a4';
  clinicName?: string;
  footerText?: string;
}) {
  const { card, qrValue, ribbon, sides, preset, clinicName, footerText } = params;
  const wantFront = sides === 'both' || sides === 'front';
  const wantBack = sides === 'both' || sides === 'back';

  const pdfDoc = await PDFDocument.create();
  const frontPng = wantFront
    ? await pdfDoc.embedPng(
        await renderCr80CardToDataUrl({ card, qrValue, side: 'front', ribbon, clinicName, footerText })
      )
    : null;
  const backPng = wantBack
    ? await pdfDoc.embedPng(
        await renderCr80CardToDataUrl({ card, qrValue, side: 'back', ribbon, clinicName, footerText })
      )
    : null;

  if (preset === 'a4') {
    const A4_W = 595.28;
    const A4_H = 841.89;
    const page = pdfDoc.addPage([A4_W, A4_H]);
    const x = (A4_W - CR80_WIDTH_PT) / 2;

    const drawTrimMarks = (cx: number, cy: number) => {
      const m = 8;
      const g = 3;
      const corners: Array<[number, number, number, number]> = [
        [cx - g - m, cy, cx - g, cy],
        [cx, cy - g - m, cx, cy - g],
        [cx + CR80_WIDTH_PT + g, cy, cx + CR80_WIDTH_PT + g + m, cy],
        [cx + CR80_WIDTH_PT, cy - g - m, cx + CR80_WIDTH_PT, cy - g],
        [cx - g - m, cy + CR80_HEIGHT_PT, cx - g, cy + CR80_HEIGHT_PT],
        [cx, cy + CR80_HEIGHT_PT + g, cx, cy + CR80_HEIGHT_PT + g + m],
        [cx + CR80_WIDTH_PT + g, cy + CR80_HEIGHT_PT, cx + CR80_WIDTH_PT + g + m, cy + CR80_HEIGHT_PT],
        [cx + CR80_WIDTH_PT, cy + CR80_HEIGHT_PT + g, cx + CR80_WIDTH_PT, cy + CR80_HEIGHT_PT + g + m],
      ];
      for (const [x1, y1, x2, y2] of corners) {
        page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: 0.6, color: rgb(0.4, 0.45, 0.52) });
      }
    };

    if (frontPng) {
      const y = wantBack ? 510 : (A4_H - CR80_HEIGHT_PT) / 2;
      page.drawText('FRONT SIDE (CR-80 · 85.60 x 53.98 mm · Print at 100% Actual Size)', {
        x,
        y: y + CR80_HEIGHT_PT + 10,
        size: 8.5,
        color: rgb(0.25, 0.3, 0.4),
      });
      page.drawImage(frontPng, { x, y, width: CR80_WIDTH_PT, height: CR80_HEIGHT_PT });
      drawTrimMarks(x, y);
    }

    if (backPng) {
      const y = wantFront ? 235 : (A4_H - CR80_HEIGHT_PT) / 2;
      page.drawText('BACK SIDE (CR-80 · 85.60 x 53.98 mm · Print at 100% Actual Size)', {
        x,
        y: y + CR80_HEIGHT_PT + 10,
        size: 8.5,
        color: rgb(0.25, 0.3, 0.4),
      });
      page.drawImage(backPng, { x, y, width: CR80_WIDTH_PT, height: CR80_HEIGHT_PT });
      drawTrimMarks(x, y);
    }
  } else {
    if (frontPng) {
      const p1 = pdfDoc.addPage([CR80_WIDTH_PT, CR80_HEIGHT_PT]);
      p1.drawImage(frontPng, { x: 0, y: 0, width: CR80_WIDTH_PT, height: CR80_HEIGHT_PT });
    }
    if (backPng) {
      const p2 = pdfDoc.addPage([CR80_WIDTH_PT, CR80_HEIGHT_PT]);
      p2.drawImage(backPng, { x: 0, y: 0, width: CR80_WIDTH_PT, height: CR80_HEIGHT_PT });
    }
  }

  const bytes = await pdfDoc.save();
  const safeId = card.identifierId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const suffix = preset === 'a4' ? 'A4-CR80' : 'Zebra-CR80';
  triggerDownload(
    new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' }),
    `${safeId}_${suffix}.pdf`
  );
}

export async function downloadCr80Pngs(params: {
  card: Cr80CardData;
  qrValue: string;
  ribbon: Cr80Ribbon;
  sides: 'both' | 'front' | 'back';
  clinicName?: string;
  footerText?: string;
}) {
  const { card, qrValue, ribbon, sides, clinicName, footerText } = params;
  const safeId = card.identifierId.replace(/[^a-zA-Z0-9_-]/g, '_');

  const saveSide = async (side: 'front' | 'back') => {
    const dataUrl = await renderCr80CardToDataUrl({
      card,
      qrValue,
      side,
      ribbon,
      clinicName,
      footerText,
    });
    const res = await fetch(dataUrl);
    const blob = await res.blob();
    triggerDownload(blob, `${safeId}_${side}_CR80_600dpi.png`);
  };

  if (sides === 'both' || sides === 'front') {
    await saveSide('front');
  }
  if (sides === 'both') {
    await new Promise((r) => setTimeout(r, 250));
  }
  if (sides === 'both' || sides === 'back') {
    await saveSide('back');
  }
}
