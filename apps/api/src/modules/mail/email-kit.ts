/**
 * Building blocks of the HTML emails. Email clients ignore CSS variables and most stylesheets,
 * so the tokens of docs/DESIGN.md §2.1 are copied here as literal values and applied inline.
 * The emails always use the dark theme, whatever the reader's device is set to: the action is
 * the route yellow, as in the dark interface.
 */
export const COLORS = {
  shell: '#0b2240',
  onShell: '#e8eef7',
  onShell2: '#8fa8c7',
  ground: '#0a121d',
  paper: '#101b2a',
  paper2: '#16233a',
  rule: '#22324a',
  rule2: '#31445f',
  ink: '#e6ecf4',
  ink2: '#a5b3c6',
  ink3: '#7f90a8',
  act: '#f2c230',
  onAct: '#1c1600',
} as const;

/** Barlow loads where the client allows web fonts; elsewhere a narrow system sans stands in. */
export const FONT_BODY = "Barlow, 'Segoe UI', Helvetica, Arial, sans-serif";
export const FONT_CONDENSED =
  "'Barlow Condensed', 'Arial Narrow', 'Roboto Condensed', 'Helvetica Neue', Arial, sans-serif";

const FONTS_URL =
  'https://fonts.googleapis.com/css2?family=Barlow:wght@400;600;700&family=Barlow+Condensed:wght@600;700&display=swap';

/** Minimal escaping for values interpolated in the HTML body. */
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

const TIME_ZONE = 'America/Argentina/Buenos_Aires';

const PRICE = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 });

/** "$ 42.000": sales show no decimals unless there are cents (docs/DESIGN.md §2.3). */
export function formatPrice(amount: string | number): string {
  return `$ ${PRICE.format(Number(amount))}`;
}

/** "24/12/2026" in Buenos Aires. */
export function formatDate(date: Date): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('es-AR', {
      timeZone: TIME_ZONE,
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  );
  return `${parts.day}/${parts.month}/${parts.year}`;
}

/** "16/12/2026 19:20" in Buenos Aires. */
export function formatDateTime(date: Date): string {
  return `${formatDate(date)} ${formatTime(date)}`;
}

/** "06:00" in Buenos Aires. */
export function formatTime(date: Date): string {
  return new Intl.DateTimeFormat('es-AR', {
    timeZone: TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

/** "jue 24 dic" in Buenos Aires (docs/DESIGN.md §2.3, list format). */
export function formatShortDay(date: Date): string {
  return new Intl.DateTimeFormat('es-AR', {
    timeZone: TIME_ZONE,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })
    .formatToParts(date)
    .filter((p) => p.type !== 'literal')
    .map((p) => p.value.replace('.', ''))
    .join(' ');
}

/**
 * The page around every email: head with the fonts and the dark theme, the hidden preview
 * text, the shell band with the shield, the paper sheet and the footer.
 */
export function emailDocument(input: {
  title: string;
  preview: string;
  company: string;
  /** Right side of the shell band, e.g. the line code. */
  badge?: string;
  body: string;
  footer: string;
}): string {
  const c = COLORS;
  const badge = input.badge
    ? `<td align="right" style="font-family:${FONT_CONDENSED};font-size:22px;font-weight:700;color:${c.onShell};letter-spacing:.02em">${escapeHtml(input.badge)}</td>`
    : '';
  return `<!doctype html>
<html lang="es-AR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark">
<meta name="supported-color-schemes" content="dark">
<title>${escapeHtml(input.title)}</title>
<link href="${FONTS_URL}" rel="stylesheet">
<style>
  body{margin:0;padding:0;-webkit-text-size-adjust:100%;background:${c.ground}}
  :root{color-scheme:dark}
  a{color:${c.act}}
  .tabular{font-variant-numeric:tabular-nums}
  @media (max-width:480px){
    .sheet{padding:24px 20px!important}
    .h1{font-size:26px!important}
    .time{font-size:26px!important}
    .btn a{display:block!important}
  }
</style>
</head>
<body style="margin:0;padding:0;background:${c.ground}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">${escapeHtml(input.preview)}&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${c.ground}">
<tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px">
<tr><td style="background:${c.shell};border-radius:10px 10px 0 0;padding:14px 24px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
<td style="width:40px"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" style="width:32px;height:32px;border:2px solid ${c.onShell};border-radius:6px;font-family:${FONT_CONDENSED};font-size:15px;font-weight:700;color:${c.onShell};line-height:32px">RN</td></tr></table></td>
<td style="padding-left:10px;font-family:${FONT_CONDENSED};font-size:22px;font-weight:700;letter-spacing:.02em;text-transform:uppercase;color:${c.onShell}">${escapeHtml(input.company)}</td>
${badge}
</tr></table>
</td></tr>
<tr><td class="sheet" style="background:${c.paper};border:1px solid ${c.rule};border-top:0;border-radius:0 0 10px 10px;padding:32px">
${input.body}
</td></tr>
<tr><td style="padding:20px 8px 0;font-family:${FONT_BODY};font-size:13px;line-height:1.5;color:${c.ink2}">
${input.footer}
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

/**
 * Button that holds up without images and in Outlook: the whole cell is the target, 48 px
 * high, yellow with dark text like the actions of the dark theme (docs/DESIGN.md §2.1).
 */
export function emailButton(label: string, url: string): string {
  const c = COLORS;
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" class="btn"><tr>
<td style="background:${c.act};border-radius:6px">
<a href="${escapeHtml(url)}" style="display:inline-block;padding:14px 24px;font-family:${FONT_BODY};font-size:16px;font-weight:700;line-height:20px;color:${c.onAct};background:${c.act};text-decoration:none;border-radius:6px">${escapeHtml(label)}</a>
</td></tr></table>`;
}
