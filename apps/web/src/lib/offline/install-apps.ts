import { APP_NAME, ROLES, type Role } from '@boleteria/shared';

/** The installable apps: the public site and one per internal role. */
export type InstallApp = 'public' | 'admin' | 'operator' | 'seller' | 'driver';

export interface InstallAppInfo {
  /** Its file in public/, with the id, start_url and icons. */
  manifest: string;
  /** Name under the icon on iPhone (Chromium takes it from the manifest). */
  title: string;
  appleIcon: string;
  /** First screen of the installed app; same as start_url in the manifest. */
  start: string;
  /** Texts of the banner. */
  heading: string;
  benefit: string;
}

export const INSTALL_APPS: Record<InstallApp, InstallAppInfo> = {
  public: {
    manifest: '/app.webmanifest',
    title: APP_NAME,
    appleIcon: '/icons/apple-touch-icon.png',
    start: '/',
    heading: `Instalá la app de ${APP_NAME}`,
    benefit: 'Buscá pasajes y encontrá tus compras y boletos desde el inicio de tu dispositivo.',
  },
  admin: {
    manifest: '/admin.webmanifest',
    title: 'Administración',
    appleIcon: '/icons/admin-apple-touch-icon.png',
    start: '/admin',
    heading: 'Instalá la app de administración',
    benefit: 'Se abre en su propia ventana, directo en el Tablero.',
  },
  operator: {
    manifest: '/operator.webmanifest',
    title: 'Operaciones',
    appleIcon: '/icons/operator-apple-touch-icon.png',
    start: '/admin',
    heading: 'Instalá la app de operaciones',
    benefit: 'Se abre en su propia ventana, directo en el Tablero.',
  },
  seller: {
    manifest: '/seller.webmanifest',
    title: 'Ventanilla',
    appleIcon: '/icons/seller-apple-touch-icon.png',
    start: '/admin/ventanilla',
    heading: 'Instalá la app de ventanilla',
    benefit: 'Se abre en su propia ventana, lista para vender.',
  },
  driver: {
    manifest: '/driver.webmanifest',
    title: 'Conductor',
    appleIcon: '/icons/apple-touch-icon.png',
    start: '/driver',
    heading: 'Instalá la app del conductor',
    benefit: 'Se abre a pantalla completa desde el inicio del teléfono y funciona sin señal.',
  },
};

/**
 * Inline script of the root layout: the browser may offer the install before React loads, and
 * does not repeat it. It keeps the event, and the manifest it was for, until InstallStore starts.
 */
export const EARLY_PROMPT_SCRIPT = `addEventListener('beforeinstallprompt',function(e){e.preventDefault();var l=document.querySelector('link[rel="manifest"]');window.__earlyInstall={event:e,manifest:l&&l.getAttribute('href')}},{once:true})`;

const BY_ROLE: Record<Role, InstallApp> = {
  ADMIN: 'admin',
  OPERATOR: 'operator',
  SELLER: 'seller',
  DRIVER: 'driver',
  CUSTOMER: 'public',
};

/** The app of a role. Takes any text because the session cookie can be edited by hand. */
export function installAppFor(role: string | null | undefined): InstallApp {
  const known = ROLES.find((r) => r === role);
  return known ? BY_ROLE[known] : 'public';
}
