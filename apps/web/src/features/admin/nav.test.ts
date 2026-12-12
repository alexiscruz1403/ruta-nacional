import { describe, expect, it } from 'vitest';
import { canOpen, itemForPath, navFor } from './nav';

const labels = (role: Parameters<typeof navFor>[0]) =>
  navFor(role).flatMap((g) => g.items.map((i) => i.label));

describe('back office navigation', () => {
  it('shows everything to the admin', () => {
    expect(labels('ADMIN')).toEqual([
      'Tablero',
      'Configuración',
      'Usuarios',
      'Sucursales',
      'Terminales',
    ]);
  });

  it('hides the company group from sellers and operators', () => {
    expect(labels('SELLER')).toEqual(['Tablero']);
    expect(navFor('OPERATOR').map((g) => g.label)).toEqual(['Operación']);
  });

  it('matches the most specific item', () => {
    expect(itemForPath('/admin/usuarios/123')?.label).toBe('Usuarios');
    expect(itemForPath('/admin')?.label).toBe('Tablero');
  });

  it('decides access by role', () => {
    expect(canOpen('ADMIN', '/admin/usuarios')).toBe(true);
    expect(canOpen('SELLER', '/admin/usuarios')).toBe(false);
    expect(canOpen('SELLER', '/admin')).toBe(true);
    expect(itemForPath('/admin/no-existe')).toBeUndefined();
    expect(canOpen('SELLER', '/admin/no-existe')).toBe(true);
  });
});
