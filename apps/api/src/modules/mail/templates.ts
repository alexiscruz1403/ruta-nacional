import { type MailMessage } from './mail.service';

/** Minimal escaping for values interpolated in the HTML body. */
function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

function layout(title: string, paragraphs: string[], action: { label: string; url: string }) {
  const body = paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join('');
  const html = `<!doctype html><html lang="es-AR"><body style="font-family:Arial,sans-serif;color:#0a121d">
<h1 style="font-size:20px">${escapeHtml(title)}</h1>${body}
<p><a href="${escapeHtml(action.url)}" style="display:inline-block;padding:12px 20px;background:#0d3a6b;color:#fff;text-decoration:none;border-radius:6px">${escapeHtml(action.label)}</a></p>
<p style="color:#5b6676;font-size:13px">Si el botón no funciona, copiá este enlace: ${escapeHtml(action.url)}</p>
</body></html>`;
  const text = [title, '', ...paragraphs, '', `${action.label}: ${action.url}`].join('\n');
  return { html, text };
}

export function verifyEmailMessage(to: string, name: string, url: string): MailMessage {
  return {
    to,
    subject: 'Confirmá tu email',
    ...layout(
      `Hola, ${name}`,
      [
        'Confirmá tu email para terminar de crear tu cuenta.',
        'Cuando lo confirmes, vas a ver en Mis compras todas las compras hechas con este email.',
        'El enlace vence en 48 horas.',
      ],
      { label: 'Confirmar mi email', url },
    ),
  };
}

export function resetPasswordMessage(to: string, name: string, url: string): MailMessage {
  return {
    to,
    subject: 'Restablecé tu contraseña',
    ...layout(
      `Hola, ${name}`,
      [
        'Pediste restablecer tu contraseña. Elegí una nueva desde este enlace.',
        'El enlace vence en 1 hora. Si no lo pediste, ignorá este email: tu contraseña no cambia.',
      ],
      { label: 'Elegir una contraseña nueva', url },
    ),
  };
}
