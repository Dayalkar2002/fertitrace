'use client';

import React, { useId } from 'react';
import { FertiTraceQRCode } from '@/components/common/fertitrace-qr-code';
import { FertiTraceBarcode } from '@/components/common/fertitrace-barcode';
import { transliterateToHindi } from '@/lib/hindi-transliterate';

const BILINGUAL_FONT_STACK =
  '"Outfit", "Noto Sans Devanagari", "Plus Jakarta Sans", "Nirmala UI", "Mangal", "Segoe UI", Arial, sans-serif';
const DISPLAY_FONT_STACK =
  '"Outfit", "Noto Sans Devanagari", "Plus Jakarta Sans", "Segoe UI", sans-serif';

export interface Cr80CardData {
  id: string;
  cardUid: string;
  holderName: string;
  holderNameHindi?: string;
  holderType: 'Patient Couple' | 'Embryologist' | 'Doctor' | 'Lab Technician' | 'Donor';
  identifierId: string;
  secondaryName?: string;
  secondaryNameHindi?: string;
  gender?: string;
  dob?: string;
  contactNo?: string;
  address?: string;
  age?: string;
  bloodGroup?: string;
  registeredDate?: string;
  doctorName?: string;
  issueDate: string;
  expiryDate: string;
  status: 'Active' | 'Suspended' | 'Revoked' | 'Expired';
  photoGradient: string;
  avatarInitials: string;
  photoUrl?: string;
}

export type Cr80Ribbon = 'ymcko' | 'resin-black';

interface Cr80CardRendererProps {
  card: Cr80CardData;
  qrValue: string;
  side: 'front' | 'back';
  ribbon?: Cr80Ribbon;
  clinicName?: string;
  footerText?: string;
  sizing?: 'fluid' | 'physical';
  className?: string;
}

function SmartXHelix({ color = '#ffffff' }: { color?: string }) {
  return (
    <svg viewBox="0 0 40 32" className="h-full w-full" fill="none">
      <path
        d="M6 25c8-2 13-16 28-18M6 7c8 2 13 16 28 18"
        stroke={color}
        strokeWidth="2.8"
        strokeLinecap="round"
      />
      <path
        d="M11 11h18M14 16h12M11 21h18"
        stroke={color}
        strokeWidth="1.8"
        strokeLinecap="round"
        opacity="0.7"
      />
    </svg>
  );
}

function NfcWaveIcon({ color = '#ffffff' }: { color?: string }) {
  return (
    <svg viewBox="0 0 28 28" className="h-full w-full" fill="none" stroke={color} strokeWidth="2.4" strokeLinecap="round">
      <path d="M7.5 18.5a6.5 6.5 0 0 0 0-9" />
      <path d="M12 21a10.5 10.5 0 0 0 0-14" />
      <path d="M16.5 23.5a14.5 14.5 0 0 0 0-19" />
      <path d="M21 25.5a18 18 0 0 0 0-23" opacity="0.85" />
    </svg>
  );
}

function OceanDnaBackdrop() {
  const uid = useId().replace(/:/g, '');
  const baseId = `oceanBase-${uid}`;
  const glowId = `oceanGlow-${uid}`;
  const helixGrad = `helixGrad-${uid}`;

  return (
    <svg
      viewBox="0 0 428 270"
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-0 h-full w-full"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={baseId} x1="0" y1="0.1" x2="1" y2="0.9">
          <stop offset="0%" stopColor="#05162d" />
          <stop offset="52%" stopColor="#092b4c" />
          <stop offset="86%" stopColor="#0d4d6b" />
          <stop offset="100%" stopColor="#12667a" />
        </linearGradient>
        <radialGradient id={glowId} cx="84%" cy="48%" r="46%">
          <stop offset="0%" stopColor="#2dd4bf" stopOpacity="0.14" />
          <stop offset="60%" stopColor="#38bdf8" stopOpacity="0.05" />
          <stop offset="100%" stopColor="#05162d" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={helixGrad} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#67e8f9" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0.04" />
        </linearGradient>
      </defs>

      <rect width="428" height="270" fill={`url(#${baseId})`} />
      <rect width="428" height="270" fill={`url(#${glowId})`} />

      <path d="M120 220 C 210 155, 290 190, 445 75" stroke="#ffffff" strokeOpacity="0.07" strokeWidth="1.2" fill="none" />
      <path d="M150 238 C 235 180, 315 210, 445 110" stroke="#67e8f9" strokeOpacity="0.09" strokeWidth="1" fill="none" />

      <g opacity="0.45">
        <path
          d="M210 150 C 245 80, 295 160, 335 82 C 365 25, 405 65, 435 15"
          stroke={`url(#${helixGrad})`}
          strokeWidth="2.4"
          fill="none"
        />
        <path
          d="M210 105 C 250 170, 295 85, 335 155 C 368 210, 405 145, 435 185"
          stroke={`url(#${helixGrad})`}
          strokeWidth="2.4"
          fill="none"
        />
        {[225, 245, 265, 285, 305, 325, 345, 365, 385, 405].map((x, idx) => (
          <line
            key={x}
            x1={x}
            y1={105 + Math.sin(idx * 0.7) * 26}
            x2={x + 6}
            y2={145 - Math.sin(idx * 0.7) * 26}
            stroke="#a5f3fc"
            strokeOpacity="0.22"
            strokeWidth="1.4"
          />
        ))}
      </g>
    </svg>
  );
}

/**
 * Single unified ISO/IEC 7810 ID-1 (CR-80 · 85.60 mm × 53.98 mm) SMART Card Renderer.
 * Displays essential patient details (Photo, Patient Name, PatID, Husband Name, DOB) + aligned QR & Code 128 Barcode.
 */
export function Cr80CardRenderer({
  card,
  qrValue,
  side,
  ribbon = 'ymcko',
  clinicName = 'SMART',
  footerText = 'Clinic Contact: +91 22 4900 8800',
  sizing = 'fluid',
  className = '',
}: Cr80CardRendererProps) {
  const isMono = ribbon === 'resin-black';
  const brand = clinicName.trim() || 'SMART';
  const contactDisplay = (card.contactNo || '').trim() || '+91 98204 51120';
  const addressDisplay =
    (card.address || '').trim() || 'Flat 402, Sunshine Residency, Bandra West, Mumbai - 400050';
  const resolvedFooter = footerText.trim() || 'Clinic Contact: +91 22 4900 8800';

  const dimensionsStyle: React.CSSProperties =
    sizing === 'physical'
      ? {
          width: '85.6mm',
          height: '53.98mm',
          aspectRatio: '85.6 / 53.98',
          containerType: 'inline-size',
        }
      : {
          width: '100%',
          aspectRatio: '85.6 / 53.98',
          containerType: 'inline-size',
        };

  const rootStyle: React.CSSProperties = {
    ...dimensionsStyle,
    fontFamily: BILINGUAL_FONT_STACK,
    WebkitFontSmoothing: 'antialiased',
    MozOsxFontSmoothing: 'grayscale',
    textRendering: 'geometricPrecision',
    WebkitPrintColorAdjust: 'exact',
    printColorAdjust: 'exact',
  };

  const hindiName = (card.holderNameHindi || '').trim() || transliterateToHindi(card.holderName);
  const hindiPartner =
    (card.secondaryNameHindi || '').trim() ||
    (card.secondaryName ? transliterateToHindi(card.secondaryName) : '');

  /* ---------------------------------------------------------------------- */
  /* BACK SIDE (REVERSE)                                                    */
  /* ---------------------------------------------------------------------- */
  if (side === 'back') {
    const barcodeValue = card.identifierId;
    return (
      <div
        className={`relative flex flex-col justify-between overflow-hidden rounded-[2.8cqw] select-none ${
          isMono
            ? 'bg-white text-slate-950 border border-slate-900'
            : 'text-white border border-cyan-300/30 shadow-lg'
        } ${className}`}
        style={rootStyle}
      >
        {!isMono && <OceanDnaBackdrop />}

        <div className="relative z-10 flex flex-1 flex-col justify-between min-h-0">
          <div>
            <div
              className={`px-[4.2cqw] pt-[1.8cqw] pb-[1cqw] text-[1.9cqw] font-semibold uppercase tracking-[0.06em] ${
                isMono ? 'text-slate-600' : 'text-cyan-100/80'
              }`}
            >
              PATIENT INFORMATION &amp; CLINIC DIRECTORY
            </div>
            <div className={`w-full h-[9cqw] ${isMono ? 'bg-slate-950' : 'bg-[#12161f]'}`} />
          </div>

          <div className="grid grid-cols-12 gap-[3cqw] px-[4.2cqw] py-[2.5cqw] flex-1 min-h-0">
            <div
              className={`col-span-6 flex flex-col justify-between pr-[2.8cqw] border-r ${
                isMono ? 'border-slate-300' : 'border-white/20'
              }`}
            >
              <div>
                <div
                  className="h-[6.6cqw] w-full rounded-[0.8cqw] border border-slate-300"
                  style={{
                    background:
                      'repeating-linear-gradient(135deg, #f8fafc, #f8fafc 3px, #e2e8f0 3px, #e2e8f0 6px)',
                  }}
                />
                <div className={`mt-[0.7cqw] text-[1.9cqw] ${isMono ? 'text-slate-700' : 'text-slate-300'}`}>
                  Authorized Signature
                </div>
              </div>

              <div className={`space-y-[0.9cqw] text-[2.05cqw] leading-[1.3] ${isMono ? 'text-slate-900' : 'text-white'}`}>
                <div>
                  <div className={`text-[1.9cqw] font-bold uppercase tracking-[0.06em] ${isMono ? 'text-slate-700' : 'text-amber-200'}`}>
                    Patient Address:
                  </div>
                  <div className={`font-medium leading-[1.32] break-words ${isMono ? 'text-slate-800' : 'text-white'}`}>
                    {addressDisplay}
                  </div>
                </div>
                <div>
                  <span className={`font-bold ${isMono ? 'text-slate-700' : 'text-amber-200'}`}>Contact:</span>{' '}
                  <span className="font-semibold">{contactDisplay}</span>
                </div>
                <div>
                  <span className={`font-bold ${isMono ? 'text-slate-700' : 'text-amber-200'}`}>DOB:</span>{' '}
                  <span>{card.dob || '14/05/1992'}</span>
                  {card.bloodGroup ? ` | ${card.bloodGroup}` : ''}
                </div>
              </div>
            </div>

            <div className="col-span-6 flex flex-col justify-between min-w-0">
              <div className="rounded-[1.2cqw] bg-white border border-slate-200 px-[2.4cqw] pt-[1.5cqw] pb-[1cqw]">
                <div className="h-[6.6cqw] w-full overflow-hidden">
                  <FertiTraceBarcode value={barcodeValue} />
                </div>
                <div className="mt-[0.5cqw] text-center font-mono text-[2cqw] font-bold tracking-wider text-slate-900 truncate">
                  PatID: {card.identifierId}
                </div>
              </div>

              <div className={`space-y-[0.7cqw] ${isMono ? 'text-slate-900' : 'text-white'}`}>
                <div>
                  <div className="text-[2.7cqw] font-extrabold tracking-[0.06em] leading-none uppercase" style={{ fontFamily: DISPLAY_FONT_STACK }}>
                    {brand}
                  </div>
                  <div className={`text-[1.95cqw] ${isMono ? 'text-slate-600' : 'text-cyan-100/85'}`}>
                    Fertility Clinic &amp; IVF Lab
                  </div>
                </div>
                <div>
                  <div className={`text-[1.85cqw] font-bold uppercase tracking-[0.05em] ${isMono ? 'text-slate-700' : 'text-amber-200'}`}>
                    Clinic Contact No:
                  </div>
                  <div className="text-[2.2cqw] font-extrabold tracking-wide">+91 22 4900 8800</div>
                </div>
                <p className={`text-[1.75cqw] leading-[1.25] ${isMono ? 'text-slate-700' : 'text-slate-200'}`}>
                  Non-transferable patient identity card. Return to clinic if found.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  /* ---------------------------------------------------------------------- */
  /* FRONT SIDE (OBVERSE) — ONE TEMPLATE · PHOTO + ESSENTIAL PATIENT FIELDS */
  /* ---------------------------------------------------------------------- */
  return (
    <div
      className={`relative flex flex-col justify-between overflow-hidden rounded-[2.8cqw] select-none ${
        isMono
          ? 'bg-white text-slate-950 border border-slate-900'
          : 'text-white border border-cyan-300/30 shadow-lg'
      } ${className}`}
      style={rootStyle}
    >
      {!isMono && <OceanDnaBackdrop />}

      <div className="relative z-10 flex flex-1 flex-col justify-between px-[4.2cqw] pt-[2.8cqw] pb-[2.2cqw] min-h-0">
        {/* Top Header */}
        <div className="flex items-start justify-between gap-[2cqw]">
          <div className="flex items-center gap-[2.2cqw] min-w-0">
            <div className="h-[6.4cqw] w-[7.6cqw] shrink-0">
              <SmartXHelix color={isMono ? '#0f172a' : '#e0f2fe'} />
            </div>
            <div className="min-w-0">
              <div
                className={`text-[3.1cqw] font-extrabold tracking-[0.07em] uppercase leading-tight truncate ${
                  isMono ? 'text-slate-950' : 'text-white'
                }`}
                style={{ fontFamily: DISPLAY_FONT_STACK }}
              >
                {brand} &bull; FERTILITY CLINIC &amp; IVF LAB
              </div>
              <div
                className={`mt-[0.65cqw] inline-block rounded-full px-[2.3cqw] py-[0.35cqw] text-[1.9cqw] font-extrabold tracking-[0.06em] uppercase ${
                  isMono
                    ? 'bg-slate-900 text-white'
                    : 'bg-gradient-to-r from-[#25a6ba] to-[#2dd4bf] text-slate-950 shadow-xs'
                }`}
              >
                PATIENT IDENTITY CARD
              </div>
            </div>
          </div>

          <div className="h-[5.8cqw] w-[5.8cqw] shrink-0 opacity-90">
            <NfcWaveIcon color={isMono ? '#0f172a' : '#ffffff'} />
          </div>
        </div>

        {/* Main Body: Photo (Left) | Bilingual Hindi + English Patient Details (Center) | QR Code (Right) */}
        <div className="flex items-center gap-[2.8cqw] my-auto pt-[0.8cqw] min-h-0">
          {/* Patient Photo */}
          <div className="shrink-0 flex items-center justify-start">
            <div
              className={`relative h-[22cqw] w-[18.2cqw] rounded-[2cqw] overflow-hidden flex items-center justify-center ${
                isMono
                  ? 'border-2 border-slate-900 bg-slate-100 text-slate-800'
                  : 'border-2 border-white/60 bg-slate-200/90 text-slate-600 shadow-md'
              }`}
            >
              {card.photoUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={card.photoUrl}
                  alt={card.holderName}
                  className="h-full w-full object-cover"
                />
              ) : (
                <svg viewBox="0 0 48 48" className="h-[13cqw] w-[13cqw]" fill="currentColor">
                  <circle cx="24" cy="17" r="8" />
                  <path d="M9 42c1.5-8.5 7.5-13 15-13s13.5 4.5 15 13" />
                </svg>
              )}
            </div>
          </div>

          {/* Center: Stylish Bilingual Patient Details (Hindi + English Name, PatID, Husband, DOB, Contact) */}
          <div className="flex-1 flex flex-col justify-center min-w-0 space-y-[0.45cqw]">
            {hindiName && (
              <div
                className={`text-[3.25cqw] font-bold leading-[1.34] tracking-[0.02em] break-words ${
                  isMono ? 'text-slate-950' : 'text-white'
                }`}
              >
                {hindiName}
              </div>
            )}

            <div
              className={`text-[3.1cqw] font-bold leading-[1.18] tracking-[0.035em] break-words ${
                isMono ? 'text-slate-950' : 'text-white'
              }`}
              style={{ fontFamily: DISPLAY_FONT_STACK }}
            >
              {card.holderName}
            </div>

            <div
              className={`h-[0.35cqw] w-[14cqw] rounded-full ${
                isMono ? 'bg-slate-900' : 'bg-gradient-to-r from-amber-300 via-cyan-300 to-teal-400'
              }`}
            />

            <div className={`pt-[0.3cqw] space-y-[0.48cqw] text-[2.1cqw] leading-[1.28] ${isMono ? 'text-slate-900' : 'text-white'}`}>
              <div className="tracking-[0.04em]">
                <span className={`font-bold uppercase text-[1.9cqw] tracking-[0.06em] ${isMono ? 'text-slate-700' : 'text-amber-200'}`}>
                  PatID:
                </span>{' '}
                <span className="font-extrabold tracking-[0.05em]">{card.identifierId}</span>
              </div>

              {card.secondaryName && (
                <div className="leading-[1.3] break-words">
                  <span className={`font-bold uppercase text-[1.9cqw] tracking-[0.05em] ${isMono ? 'text-slate-700' : 'text-amber-200'}`}>
                    पति / Husband:
                  </span>{' '}
                  <span className="font-bold">{hindiPartner}</span>
                  <span className={`font-semibold tracking-[0.02em] ${isMono ? 'text-slate-800' : 'text-slate-100'}`}>
                    {' '}• {card.secondaryName}
                  </span>
                </div>
              )}

              <div className="tracking-[0.03em]">
                <span className={`font-bold uppercase text-[1.9cqw] tracking-[0.06em] ${isMono ? 'text-slate-700' : 'text-amber-200'}`}>
                  DOB:
                </span>{' '}
                <span className="font-semibold">{card.dob || '14/05/1992'}</span>
              </div>

              <div className="tracking-[0.03em]">
                <span className={`font-bold uppercase text-[1.9cqw] tracking-[0.06em] ${isMono ? 'text-slate-700' : 'text-amber-200'}`}>
                  Contact:
                </span>{' '}
                <span className="font-bold">{contactDisplay}</span>
              </div>
            </div>
          </div>

          {/* Right Column: Clean Witness QR Code (no RFID UID text) */}
          <div className="shrink-0 flex flex-col items-end justify-center">
            <div
              className={`w-[17cqw] h-[17cqw] rounded-[1.5cqw] bg-white p-[1.1cqw] shadow-md overflow-hidden ${
                isMono ? 'border border-slate-900' : 'ring-1 ring-white/40'
              }`}
            >
              <FertiTraceQRCode value={qrValue} size={240} fluid />
            </div>
          </div>
        </div>

        {/* Bottom Footer Details Bar: Brand + Clinic Contact No (No Website URL) */}
        <div
          className={`flex items-center justify-between gap-[2cqw] border-t pt-[1.1cqw] text-[1.8cqw] tracking-[0.04em] ${
            isMono
              ? 'border-slate-300 text-slate-800'
              : 'border-cyan-200/25 text-cyan-50'
          }`}
          style={{ fontFamily: DISPLAY_FONT_STACK }}
        >
          <span className="truncate uppercase font-bold tracking-[0.06em]">
            {brand} IVF &bull; LIFETIME PATIENT CARD
          </span>
          <span className={`truncate font-bold ${isMono ? 'text-slate-900' : 'text-amber-200'}`}>
            {resolvedFooter}
          </span>
        </div>
      </div>
    </div>
  );
}
