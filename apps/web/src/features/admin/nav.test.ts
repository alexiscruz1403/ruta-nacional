import { describe, expect, it } from 'vitest';
import { canOpen, itemForPath, navFor } from './nav';

const labels = (role: Parameters<typeof navFor>[0]) =>
  navFor(role).flatMap((g) => g.items.map((i) => i.label));

describe('back office navigation', () => {
  it('shows everything to the admin', () => {
    expect(labels('ADMIN')).toEqual([
      'Tablero',
      'Líneas',
      'Paradas',
      'Vehículos',
      'Planos',
      'Conductores',
      'Configuración',
      'Usuarios',
      'Sucursales',
      'Terminales',
    ]);
  });

  it('hides the company group from sellers and operators', () => {
    expect(labels('SELLER')).toEqual(['Tablero']);
    expect(navFor('OPERATOR').map((g) => g.label)).toEqual(['Operación', 'Red', 'Flota']);
  });

  it('opens editors under their list item', () => {
    expect(itemForPath('/admin/planos/nuevo')?.label).toBe('Planos');
    expect(canOpen('OPERATOR', '/admin/lineas/123')).toBe(true);
    expect(canOpen('SELLER', '/admin/lineas/123')).toBe(false);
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
