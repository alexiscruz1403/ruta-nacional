// Renders the icons of the installable apps (public/icons) from an SVG with the installed Chrome.
// Run it again only when the mark changes: node scripts/pwa-icons.mjs
import { chromium } from '@playwright/test';

// Icons are images: the colors are the --shell, --on-shell, --signal and --on-signal tokens of docs/DESIGN.md.
const SHELL = '#0d3a6b';
const ON_SHELL = '#f3f7fc';
const SIGNAL = '#f2c230';
const ON_SIGNAL = '#1c1600';

/**
 * The "RN" mark of the top bar, scaled; `inset` leaves the maskable safe zone. `tag` adds a band
 * that tells the back office apps apart on the home screen.
 */
const svg = (size, inset, tag) => {
  const box = size * (1 - 2 * inset);
  const o = size * inset;
  const stroke = box * 0.06;
  const center = tag ? o + box * 0.38 : size / 2;
  const band = tag
    ? `<rect x="${o + box * 0.06}" y="${o + box * 0.6}" width="${box * 0.88}" height="${box * 0.3}"
    rx="${box * 0.06}" fill="${SIGNAL}" />
  <text x="${size / 2}" y="${o + box * 0.76}" fill="${ON_SIGNAL}" text-anchor="middle"
    dominant-baseline="central" font-family="'Arial Narrow', Arial, sans-serif"
    font-weight="700" font-size="${box * 0.24}">${tag}</text>`
    : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <rect width="${size}" height="${size}" fill="${SHELL}" />
  <rect x="${o + box * 0.12}" y="${o + box * 0.12}" width="${box * 0.76}" height="${box * 0.76}"
    rx="${box * 0.16}" fill="none" stroke="${ON_SHELL}" stroke-width="${stroke}" />
  <text x="${size / 2}" y="${center}" fill="${ON_SHELL}" text-anchor="middle"
    dominant-baseline="central" font-family="'Arial Narrow', Arial, sans-serif"
    font-weight="700" font-size="${box * 0.36}" letter-spacing="${-box * 0.01}">RN</text>
  ${band}
</svg>`;
};

const ICONS = [
  { file: 'icon-192.png', size: 192, inset: 0.04 },
  { file: 'icon-512.png', size: 512, inset: 0.04 },
  { file: 'maskable-512.png', size: 512, inset: 0.14 },
  { file: 'apple-touch-icon.png', size: 180, inset: 0.06 },
];

/** The public site and the driver app use the plain mark. */
const SETS = [
  { prefix: '' },
  { prefix: 'admin-', tag: 'ADM' },
  { prefix: 'operator-', tag: 'OPE' },
  { prefix: 'seller-', tag: 'VEN' },
];

const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage();
for (const { prefix, tag } of SETS) {
  for (const { file, size, inset } of ICONS) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<body style="margin:0">${svg(size, inset, tag)}</body>`);
    await page.screenshot({ path: `public/icons/${prefix}${file}`, omitBackground: false });
    console.log(`public/icons/${prefix}${file}`);
  }
}
await browser.close();
