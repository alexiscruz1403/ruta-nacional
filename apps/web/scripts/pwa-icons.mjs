// Renders the driver app icons (public/icons) from an SVG with the installed Chrome.
// Run it again only when the mark changes: node scripts/pwa-icons.mjs
import { chromium } from '@playwright/test';

// Icons are images: the colors are the --shell and --on-shell tokens of docs/DESIGN.md.
const SHELL = '#0d3a6b';
const ON_SHELL = '#f3f7fc';

/** The "RN" mark of the top bar, scaled; `inset` leaves the maskable safe zone. */
const svg = (size, inset) => {
  const box = size * (1 - 2 * inset);
  const o = size * inset;
  const stroke = box * 0.06;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <rect width="${size}" height="${size}" fill="${SHELL}" />
  <rect x="${o + box * 0.12}" y="${o + box * 0.12}" width="${box * 0.76}" height="${box * 0.76}"
    rx="${box * 0.16}" fill="none" stroke="${ON_SHELL}" stroke-width="${stroke}" />
  <text x="${size / 2}" y="${size / 2}" fill="${ON_SHELL}" text-anchor="middle"
    dominant-baseline="central" font-family="'Arial Narrow', Arial, sans-serif"
    font-weight="700" font-size="${box * 0.36}" letter-spacing="${-box * 0.01}">RN</text>
</svg>`;
};

const ICONS = [
  { file: 'icon-192.png', size: 192, inset: 0.04 },
  { file: 'icon-512.png', size: 512, inset: 0.04 },
  { file: 'maskable-512.png', size: 512, inset: 0.14 },
  { file: 'apple-touch-icon.png', size: 180, inset: 0.06 },
];

const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage();
for (const { file, size, inset } of ICONS) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<body style="margin:0">${svg(size, inset)}</body>`);
  await page.screenshot({ path: `public/icons/${file}`, omitBackground: false });
  console.log(`public/icons/${file}`);
}
await browser.close();
