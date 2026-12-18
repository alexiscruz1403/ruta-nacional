// Copies the ZXing reader (QR decoding on browsers without BarcodeDetector) into public/, so
// the driver's scanner loads it from our own origin instead of a CDN.
import { copyFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const fromWeb = createRequire(path.resolve('package.json'));
const fromScanner = createRequire(fromWeb.resolve('@yudiel/react-qr-scanner'));
const fromDetector = createRequire(fromScanner.resolve('barcode-detector'));
const wasm = fromDetector.resolve('zxing-wasm/reader/zxing_reader.wasm');

mkdirSync('public/zxing', { recursive: true });
copyFileSync(wasm, 'public/zxing/zxing_reader.wasm');
