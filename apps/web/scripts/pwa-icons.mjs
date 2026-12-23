// Renders the icons of the installable apps (public/icons) and the favicon (src/app) from the LOGO
// of packages/shared with the installed Chrome. Run it again only when the mark changes, from
// apps/web and with packages/shared built: node scripts/pwa-icons.mjs
import { writeFile } from 'node:fs/promises';
import { LOGO } from '@boleteria/shared';
import { chromium } from '@playwright/test';

// Icons are images: the colors are the --shell, --on-shell, --signal and --on-signal tokens of docs/DESIGN.md.
const SHELL = '#0d3a6b';
const ON_SHELL = '#f3f7fc';
const SIGNAL = '#f2c230';
const ON_SIGNAL = '#1c1600';

/** The logo at (x, y) with side `side`. `fill` paints the inside of the shield. */
const logo = (
  x,
  y,
  side,
  fill = 'none',
) => `<g transform="translate(${x} ${y}) scale(${side / LOGO.size})">
    <path d="${LOGO.shield}" fill="${fill}" stroke="${ON_SHELL}" stroke-width="${LOGO.shieldStroke}" />
    <path d="${LOGO.letters}" fill="${ON_SHELL}" fill-rule="evenodd" />
    <path d="${LOGO.line}" fill="${SIGNAL}" />
  </g>`;

/**
 * App icon: the logo over the shell color; `inset` leaves the maskable safe zone. `tag` adds a
 * band that tells the back office apps apart on the home screen.
 */
const svg = (size, inset, tag) => {
  const box = size * (1 - 2 * inset);
  const o = size * inset;
  const side = box * (tag ? 0.6 : 0.8);
  const band = tag
    ? `<rect x="${o + box * 0.08}" y="${o + box * 0.68}" width="${box * 0.84}" height="${box * 0.27}"
    rx="${box * 0.06}" fill="${SIGNAL}" />
  <text x="${size / 2}" y="${o + box * 0.825}" fill="${ON_SIGNAL}" text-anchor="middle"
    dominant-baseline="central" font-family="'Arial Narrow', Arial, sans-serif"
    font-weight="700" font-size="${box * 0.23}">${tag}</text>`
    : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <rect width="${size}" height="${size}" fill="${SHELL}" />
  ${logo((size - side) / 2, tag ? o + box * 0.04 : (size - side) / 2, side)}
  ${band}
</svg>`;
};

/** Browser tab: the bare shield, filled so it reads over light and dark tabs. */
const favicon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${LOGO.size} ${LOGO.size}">
  ${logo(0, 0, LOGO.size, SHELL)}
</svg>
`;

/** An .ico with one PNG per size. */
function ico(images) {
  const header = Buffer.alloc(6 + 16 * images.length);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach(({ size, png }, i) => {
    const at = 6 + 16 * i;
    header.writeUInt8(size, at);
    header.writeUInt8(size, at + 1);
    header.writeUInt16LE(1, at + 4);
    header.writeUInt16LE(32, at + 6);
    header.writeUInt32LE(png.length, at + 8);
    header.writeUInt32LE(offset, at + 12);
    offset += png.length;
  });
  return Buffer.concat([header, ...images.map(({ png }) => png)]);
}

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

await writeFile('src/app/icon.svg', favicon);
const images = [];
for (const size of [16, 32, 48]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${favicon}`,
  );
  images.push({ size, png: await page.screenshot({ omitBackground: true }) });
}
await writeFile('src/app/favicon.ico', ico(images));
console.log('src/app/icon.svg, src/app/favicon.ico');
await browser.close();
