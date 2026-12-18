'use client';

import { type IScannerError, Scanner, setZXingModuleOverrides } from '@yudiel/react-qr-scanner';

// Browsers without BarcodeDetector decode with ZXing: load its WASM from our own origin
// (copied to public/zxing by scripts/copy-zxing.mjs), never from a CDN.
setZXingModuleOverrides({
  locateFile: (path: string, prefix: string) =>
    path.endsWith('.wasm') ? `/zxing/${path}` : prefix + path,
});

/**
 * Camera viewfinder with a yellow frame and a sweep line (docs/DESIGN.md §5.7). Loaded only in
 * the browser (next/dynamic) because it needs the camera.
 */
export default function QrReader({
  paused,
  onRead,
  onError,
}: {
  paused: boolean;
  onRead(text: string): void;
  onError(error: IScannerError): void;
}) {
  return (
    <div className="relative aspect-square w-full overflow-hidden rounded-xl bg-shell">
      <Scanner
        paused={paused}
        formats={['qr_code']}
        sound={false}
        components={{ finder: false }}
        onScan={(codes) => {
          const text = codes[0]?.rawValue;
          if (text) onRead(text);
        }}
        onError={onError}
        styles={{ container: { width: '100%', height: '100%' } }}
        classNames={{ video: 'size-full object-cover' }}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-[14%] rounded-lg border-4 border-signal"
      />
      {paused ? null : (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-x-[16%] h-0.5 bg-signal motion-safe:animate-[scan-sweep_2.4s_ease-in-out_infinite] motion-reduce:hidden"
          style={{ top: '18%' }}
        />
      )}
      <p className="absolute inset-x-0 bottom-3 text-center text-[15px] font-semibold text-on-shell">
        Apuntá al QR del boleto
      </p>
    </div>
  );
}
