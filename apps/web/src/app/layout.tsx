import { APP_NAME } from '@boleteria/shared';
import type { Metadata, Viewport } from 'next';
import { Barlow, Barlow_Condensed } from 'next/font/google';
import { type ReactNode } from 'react';
import { EARLY_PROMPT_SCRIPT } from '@/lib/offline/install-apps';
import { Providers } from './providers';
import './globals.css';

const barlow = Barlow({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  display: 'swap',
  variable: '--font-barlow',
});

const barlowCondensed = Barlow_Condensed({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  display: 'swap',
  variable: '--font-barlow-condensed',
});

export const metadata: Metadata = {
  title: { default: APP_NAME, template: `%s | ${APP_NAME}` },
  description: 'Pasajes de colectivo de media y larga distancia.',
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#0d3a6b' },
    { media: '(prefers-color-scheme: dark)', color: '#0b2240' },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="es-AR"
      className={`${barlow.variable} ${barlowCondensed.variable}`}
      // next-themes sets data-theme before hydration
      suppressHydrationWarning
    >
      <body>
        <script dangerouslySetInnerHTML={{ __html: EARLY_PROMPT_SCRIPT }} />
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
