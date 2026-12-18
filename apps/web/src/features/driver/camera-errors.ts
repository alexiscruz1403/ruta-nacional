import { type IScannerError } from '@yudiel/react-qr-scanner';

/** What to tell the driver when the camera does not open. */
const ERRORS: Partial<Record<IScannerError['kind'], string>> = {
  'permission-denied': 'Dale permiso a la cámara en el navegador y volvé a abrir esta pantalla.',
  'no-camera': 'No encontramos una cámara en este dispositivo.',
  'in-use': 'Otra aplicación está usando la cámara. Cerrala y volvé a intentar.',
  'insecure-context': 'La cámara solo funciona en una conexión segura (https).',
  unsupported: 'Este navegador no puede leer códigos QR con la cámara.',
};

export function cameraErrorText(error: IScannerError): string {
  return ERRORS[error.kind] ?? 'No pudimos abrir la cámara.';
}
