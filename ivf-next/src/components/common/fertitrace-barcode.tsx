'use client';

import { encodeCode128 } from '@/lib/code128';

interface FertiTraceBarcodeProps {
  value: string;
  className?: string;
}

/**
 * Code 128 symbol that fills its parent box.
 * Quiet zones are inside the SVG so a card or straw edge cannot clip the bars.
 */
export function FertiTraceBarcode({ value, className = '' }: FertiTraceBarcodeProps) {
  const encoded = encodeCode128(value);
  if (!encoded) return null;

  return (
    <svg
      viewBox={`0 0 ${encoded.total} 100`}
      preserveAspectRatio="none"
      role="img"
      aria-label={value}
      className={className}
      style={{ display: 'block', width: '100%', height: '100%', background: '#ffffff' }}
    >
      <rect width={encoded.total} height="100" fill="#ffffff" />
      {encoded.bars.map((bar, index) => (
        <rect key={index} x={bar.x} y="0" width={bar.w} height="100" fill="#000000" />
      ))}
    </svg>
  );
}
