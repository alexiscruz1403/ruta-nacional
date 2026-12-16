import QRCode from 'qrcode';
import { useMemo } from 'react';
import { cn } from '@/lib/utils';

/**
 * QR drawn as SVG paths so it takes the `--qr-fg` / `--qr-bg` tokens: always dark on light,
 * also in the dark theme (docs/DESIGN.md §5.6).
 */
export function QrCode({
  value,
  size,
  label,
  className,
}: {
  value: string;
  size: number;
  label: string;
  className?: string;
}) {
  const { path, count } = useMemo(() => {
    const qr = QRCode.create(value, { errorCorrectionLevel: 'M' });
    const n = qr.modules.size;
    let d = '';
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        if (qr.modules.get(y, x)) d += `M${x + 2} ${y + 2}h1v1h-1z`;
      }
    }
    return { path: d, count: n + 4 };
  }, [value]);

  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${count} ${count}`}
      width={size}
      height={size}
      shapeRendering="crispEdges"
      className={cn('shrink-0 rounded-sm bg-qr-bg', className)}
    >
      <path d={path} className="fill-qr-fg" />
    </svg>
  );
}
